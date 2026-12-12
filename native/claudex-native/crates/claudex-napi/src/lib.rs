use claudex_core::branding::branded_module;
use claudex_core::diff::changed_ranges_pair;
use claudex_core::mentions::{
    list_folder, rank_mention_indices, MentionEntry, DEFAULT_MAX_DEPTH, DEFAULT_MAX_ENTRIES,
    DEFAULT_MAX_RESULTS,
};
use napi::bindgen_prelude::*;
use napi_derive::napi;
use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

#[napi(object)]
pub struct JsMentionFile {
    pub path: String,
    pub kind: String,
}

impl From<MentionEntry> for JsMentionFile {
    fn from(entry: MentionEntry) -> Self {
        Self {
            path: entry.path,
            kind: entry.kind,
        }
    }
}

struct CachedListing {
    at: Instant,
    respect_gitignore: bool,
    entries: Vec<MentionEntry>,
    lower_paths: Vec<String>,
    utf16_lens: Vec<usize>,
}

fn cache() -> &'static Mutex<HashMap<String, CachedListing>> {
    static CACHE: OnceLock<Mutex<HashMap<String, CachedListing>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

const CACHE_TTL: Duration = Duration::from_secs(5);

fn score_cached(lower: &str, search: &str, search_is_ascii: bool, search_chars: &[char]) -> Option<u8> {
    if search.is_empty() {
        return Some(if lower.contains('/') { 1 } else { 0 });
    }
    let name = match lower.rfind('/') {
        Some(pos) => &lower[pos + 1..],
        None => lower,
    };
    if name.starts_with(search) {
        return Some(0);
    }
    if name.contains(search) {
        return Some(1);
    }
    if lower.contains(search) {
        return Some(2);
    }
    if search_is_ascii && lower.is_ascii() {
        let mut idx = 0usize;
        let sb = search.as_bytes();
        for &b in lower.as_bytes() {
            if b == sb[idx] {
                idx += 1;
                if idx == sb.len() {
                    return Some(3);
                }
            }
        }
        return None;
    }
    let mut idx = 0usize;
    for ch in lower.chars() {
        if idx < search_chars.len() && ch == search_chars[idx] {
            idx += 1;
            if idx == search_chars.len() {
                return Some(3);
            }
        }
    }
    None
}

#[napi]
pub fn native_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[napi]
pub fn list_folder_native(
    root: String,
    max_entries: Option<u32>,
    max_depth: Option<u32>,
    respect_gitignore: Option<bool>,
) -> Result<Vec<JsMentionFile>> {
    let entries = list_folder(
        Path::new(&root),
        max_entries.map(|v| v as usize).unwrap_or(DEFAULT_MAX_ENTRIES),
        max_depth.map(|v| v as usize).unwrap_or(DEFAULT_MAX_DEPTH),
        respect_gitignore.unwrap_or(true),
    )
    .map_err(|err| Error::from_reason(err.to_string()))?;
    Ok(entries.into_iter().map(JsMentionFile::from).collect())
}

/// Zero-marshaling cached mention search: walks `root` (respecting `.gitignore` +
/// symlink boundary) at most once per 5s, keeps pre-lowercased entries in Rust,
/// and returns only the top `max_results` hits per keystroke.
#[napi]
pub fn mention_files_native(
    root: String,
    query: String,
    max_results: Option<u32>,
    respect_gitignore: Option<bool>,
) -> Result<Vec<JsMentionFile>> {
    let limit = max_results.map(|v| v as usize).unwrap_or(DEFAULT_MAX_RESULTS);
    let use_gi = respect_gitignore.unwrap_or(true);
    let now = Instant::now();

    let mut guard = cache()
        .lock()
        .map_err(|_| Error::from_reason("mention cache poisoned"))?;

    guard.retain(|_, v| now.duration_since(v.at) <= CACHE_TTL);

    let needs_refresh = match guard.get(&root) {
        Some(existing) => existing.respect_gitignore != use_gi,
        None => true,
    };

    if needs_refresh {
        let entries = list_folder(
            Path::new(&root),
            DEFAULT_MAX_ENTRIES,
            DEFAULT_MAX_DEPTH,
            use_gi,
        )
        .map_err(|err| Error::from_reason(err.to_string()))?;
        let lower_paths: Vec<String> = entries
            .iter()
            .map(|e| {
                if e.path.is_ascii() {
                    e.path.to_ascii_lowercase()
                } else {
                    e.path.to_lowercase()
                }
            })
            .collect();
        let utf16_lens: Vec<usize> = entries
            .iter()
            .map(|e| {
                if e.path.is_ascii() {
                    e.path.len()
                } else {
                    e.path.encode_utf16().count()
                }
            })
            .collect();
        guard.insert(
            root.clone(),
            CachedListing {
                at: now,
                respect_gitignore: use_gi,
                entries,
                lower_paths,
                utf16_lens,
            },
        );
    }

    let listing = guard.get(&root).unwrap();
    let search = query.to_lowercase().replace('\\', "/");
    let search_is_ascii = search.is_ascii();
    let search_chars: Vec<char> = if search_is_ascii {
        Vec::new()
    } else {
        search.chars().collect()
    };

    let mut scored: Vec<(u8, usize, usize)> = Vec::with_capacity(listing.entries.len().min(512));
    for (i, lower) in listing.lower_paths.iter().enumerate() {
        if let Some(score) = score_cached(lower, &search, search_is_ascii, &search_chars) {
            scored.push((score, listing.utf16_lens[i], i));
        }
    }

    let cmp = |a: &(u8, usize, usize), b: &(u8, usize, usize)| {
        a.0.cmp(&b.0)
            .then_with(|| a.1.cmp(&b.1))
            .then_with(|| listing.lower_paths[a.2].cmp(&listing.lower_paths[b.2]))
            .then_with(|| listing.entries[a.2].path.cmp(&listing.entries[b.2].path))
    };

    if scored.len() > limit {
        scored.select_nth_unstable_by(limit, cmp);
        scored.truncate(limit);
    }
    scored.sort_by(cmp);

    Ok(scored
        .into_iter()
        .map(|(_, _, idx)| JsMentionFile {
            path: listing.entries[idx].path.clone(),
            kind: listing.entries[idx].kind.clone(),
        })
        .collect())
}

#[napi]
pub fn rank_mention_indices_native(
    paths: Vec<String>,
    query: String,
    max_results: Option<u32>,
) -> Vec<u32> {
    let refs: Vec<&str> = paths.iter().map(String::as_str).collect();
    rank_mention_indices(
        &refs,
        &query,
        max_results.map(|v| v as usize).unwrap_or(DEFAULT_MAX_RESULTS),
    )
}

#[napi(object)]
pub struct JsChangedRangesPair {
    pub removed: Vec<Vec<u32>>,
    pub inserted: Vec<Vec<u32>>,
}

#[napi]
pub fn changed_ranges_pair_native(a: String, b: String) -> JsChangedRangesPair {
    let (rem, ins) = changed_ranges_pair(&a, &b);
    JsChangedRangesPair {
        removed: rem.into_iter().map(|[f, t]| vec![f, t]).collect(),
        inserted: ins.into_iter().map(|[f, t]| vec![f, t]).collect(),
    }
}

#[napi]
pub fn branded_module_native(text: String) -> String {
    branded_module(&text)
}
