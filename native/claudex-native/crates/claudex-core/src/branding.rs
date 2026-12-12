use aho_corasick::AhoCorasick;
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::Path;

#[inline]
fn is_js_word_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

/// Replaces word-bounded `claude.ai`, `Anthropic`, `Claude` -> `Claudex`
/// identically to JS `renames` in `scripts/official-web-assets.mjs`.
fn apply_renames(input: &str) -> String {
    let mut current = input.to_string();
    for needle in ["claude.ai", "Anthropic", "Claude"] {
        if !current.contains(needle) {
            continue;
        }
        let bytes = current.as_bytes();
        let nlen = needle.len();
        let mut out = String::with_capacity(current.len() + 16);
        let mut pos = 0usize;
        while let Some(rel) = current[pos..].find(needle) {
            let idx = pos + rel;
            let end = idx + nlen;
            let left_ok = idx == 0 || !is_js_word_byte(bytes[idx - 1]);
            let right_ok = end == bytes.len() || !is_js_word_byte(bytes[end]);
            if left_ok && right_ok {
                out.push_str(&current[pos..idx]);
                out.push_str("Claudex");
                pos = end;
            } else {
                out.push_str(&current[pos..idx + 1]);
                pos = idx + 1;
            }
        }
        out.push_str(&current[pos..]);
        current = out;
    }
    current
}

fn find_json_string_end(bytes: &[u8], open_quote: usize) -> Option<usize> {
    let mut i = open_quote + 1;
    while i < bytes.len() {
        match bytes[i] {
            b'\\' => {
                if i + 1 >= bytes.len() {
                    return None;
                }
                i += 2;
            }
            b'"' => return Some(i),
            b'\n' => return None,
            _ => i += 1,
        }
    }
    None
}

/// Exact Rust implementation of `scripts/official-web-assets.mjs#brandedModule`.
/// Uses fast pre-scan so files without `defaultMessage:` or `"Claude` are zero-copy.
pub fn branded_module(text: &str) -> String {
    let has_default_msg = text.contains("defaultMessage:");
    let has_claude_lit = text.contains("\"Claude");
    if !has_default_msg && !has_claude_lit {
        return text.to_string();
    }

    // Pass 1: /(defaultMessage:\s*)("(?:[^"\\\n]|\\.)*")/g
    let pass1 = if has_default_msg {
        let bytes = text.as_bytes();
        let mut out = String::with_capacity(text.len());
        let mut cursor = 0usize;
        while let Some(rel) = text[cursor..].find("defaultMessage:") {
            let start = cursor + rel;
            let mut j = start + "defaultMessage:".len();
            while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            if j < bytes.len() && bytes[j] == b'"' {
                if let Some(close_quote) = find_json_string_end(bytes, j) {
                    let quoted = &text[j..=close_quote];
                    if let Ok(decoded) = serde_json::from_str::<String>(quoted) {
                        let renamed = apply_renames(&decoded);
                        if let Ok(reencoded) = serde_json::to_string(&renamed) {
                            out.push_str(&text[cursor..j]);
                            out.push_str(&reencoded);
                            cursor = close_quote + 1;
                            continue;
                        }
                    }
                }
            }
            out.push_str(&text[cursor..start + "defaultMessage:".len()]);
            cursor = start + "defaultMessage:".len();
        }
        out.push_str(&text[cursor..]);
        out
    } else {
        text.to_string()
    };

    // Pass 2: /(?<!id: )"Claude( Code| Nest)?"/g
    if !pass1.contains("\"Claude") {
        return pass1;
    }
    let ac = AhoCorasick::new(["\"Claude Code\"", "\"Claude Nest\"", "\"Claude\""]).unwrap();
    let mut out = String::with_capacity(pass1.len() + 16);
    let mut last = 0usize;
    let pbytes = pass1.as_bytes();
    for mat in ac.find_iter(&pass1) {
        let start = mat.start();
        let end = mat.end();
        let preceded_by_id = start >= 4 && &pbytes[start - 4..start] == b"id: ";
        if preceded_by_id {
            continue;
        }
        out.push_str(&pass1[last..start]);
        match mat.pattern().as_usize() {
            0 => out.push_str("\"Claudex Code\""),
            1 => out.push_str("\"Claudex Nest\""),
            _ => out.push_str("\"Claudex\""),
        }
        last = end;
    }
    out.push_str(&pass1[last..]);
    out
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    let mut out = String::with_capacity(64);
    const HEX: &[u8; 16] = b"0123456789abcdef";
    for b in digest {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0xf) as usize] as char);
    }
    out
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AssetScanRow {
    pub file: String,
    pub bytes: usize,
    pub raw_sha256: String,
    pub branded_sha256: String,
    pub changed: bool,
}

/// Scans all `.js` assets in `dir` in parallel across all CPU cores using Rayon,
/// applying `branded_module` and computing both raw and branded SHA-256 digests.
pub fn scan_js_assets_parallel(dir: &Path) -> std::io::Result<Vec<AssetScanRow>> {
    let mut names: Vec<String> = fs::read_dir(dir)?
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            if name.ends_with(".js") && entry.file_type().ok()?.is_file() {
                Some(name)
            } else {
                None
            }
        })
        .collect();
    names.sort();

    let rows: std::io::Result<Vec<AssetScanRow>> = names
        .into_par_iter()
        .map(|name| {
            let raw = fs::read_to_string(dir.join(&name))?;
            let raw_sha256 = sha256_hex(raw.as_bytes());
            let branded = branded_module(&raw);
            let changed = branded != raw;
            let branded_sha256 = if changed {
                sha256_hex(branded.as_bytes())
            } else {
                raw_sha256.clone()
            };
            Ok(AssetScanRow {
                file: name,
                bytes: raw.len(),
                raw_sha256,
                branded_sha256,
                changed,
            })
        })
        .collect();
    rows
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn brands_default_messages_and_skips_id_literals() {
        let src = r#"const x = { id: "Claude", defaultMessage: "Visit claude.ai by Anthropic for Claude!" }; const a = "Claude Code"; const b = "Claude Nest"; const c = "Claude";"#;
        let out = branded_module(src);
        assert_eq!(
            out,
            r#"const x = { id: "Claude", defaultMessage: "Visit Claudex by Claudex for Claudex!" }; const a = "Claudex Code"; const b = "Claudex Nest"; const c = "Claudex";"#
        );
    }

    #[test]
    fn preserves_escaped_quotes_and_word_boundaries() {
        let src = r#"defaultMessage: "Say \"Claude\" not MyClaude or claude.ai.org""#;
        let out = branded_module(src);
        assert_eq!(
            out,
            r#"defaultMessage: "Say \"Claudex\" not MyClaude or Claudex.org""#
        );
    }
}
