/// High-speed word-level token LCS matching `shared/diff-model.ts#changedRanges`
/// and `changedRangesPair` bit-for-bit using UTF-16 code-unit offsets.

#[derive(Debug, Clone, Copy)]
struct Token<'a> {
    kind: TokenSlice<'a>,
    utf16_start: u32,
    utf16_end: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum TokenSlice<'a> {
    Str(&'a str),
    Unit(u16),
}

#[inline]
fn is_js_whitespace(ch: char) -> bool {
    ch.is_whitespace() || ch == '\u{FEFF}'
}

#[inline]
fn is_word_char(ch: char) -> bool {
    ch.is_ascii_alphanumeric() || ch == '_' || ch == '$'
}

/// Tokenizes `text` identically to JS `/\s+|[A-Za-z0-9_$]+|[^\sA-Za-z0-9_$]/g`,
/// preserving UTF-16 offsets (including surrogate-pair splitting for astral chars).
fn tokenize(text: &str) -> Vec<Token<'_>> {
    let mut tokens = Vec::with_capacity((text.len() / 3).max(8));
    let mut iter = text.char_indices().peekable();
    let mut utf16_pos: u32 = 0;

    while let Some((byte_start, ch)) = iter.next() {
        if is_js_whitespace(ch) {
            let start_u16 = utf16_pos;
            utf16_pos += ch.len_utf16() as u32;
            let mut byte_end = byte_start + ch.len_utf8();
            while let Some(&(next_byte, next_ch)) = iter.peek() {
                if is_js_whitespace(next_ch) {
                    iter.next();
                    utf16_pos += next_ch.len_utf16() as u32;
                    byte_end = next_byte + next_ch.len_utf8();
                } else {
                    break;
                }
            }
            tokens.push(Token {
                kind: TokenSlice::Str(&text[byte_start..byte_end]),
                utf16_start: start_u16,
                utf16_end: utf16_pos,
            });
        } else if is_word_char(ch) {
            let start_u16 = utf16_pos;
            utf16_pos += 1;
            let mut byte_end = byte_start + 1;
            while let Some(&(next_byte, next_ch)) = iter.peek() {
                if is_word_char(next_ch) {
                    iter.next();
                    utf16_pos += 1;
                    byte_end = next_byte + 1;
                } else {
                    break;
                }
            }
            tokens.push(Token {
                kind: TokenSlice::Str(&text[byte_start..byte_end]),
                utf16_start: start_u16,
                utf16_end: utf16_pos,
            });
        } else if ch.len_utf16() == 1 {
            let start_u16 = utf16_pos;
            utf16_pos += 1;
            tokens.push(Token {
                kind: TokenSlice::Str(&text[byte_start..byte_start + ch.len_utf8()]),
                utf16_start: start_u16,
                utf16_end: utf16_pos,
            });
        } else {
            // JS regex without `/u` splits astral code points into two UTF-16 code units.
            let mut buf = [0u16; 2];
            for unit in ch.encode_utf16(&mut buf) {
                let start_u16 = utf16_pos;
                utf16_pos += 1;
                tokens.push(Token {
                    kind: TokenSlice::Unit(*unit),
                    utf16_start: start_u16,
                    utf16_end: utf16_pos,
                });
            }
        }
    }

    tokens
}

fn leading_indent_utf16(text: &str) -> u32 {
    let mut n: u32 = 0;
    for ch in text.chars() {
        if is_js_whitespace(ch) {
            n += ch.len_utf16() as u32;
        } else {
            break;
        }
    }
    n
}

fn push_range(ranges: &mut Vec<[u32; 2]>, from: u32, to: u32) {
    if let Some(last) = ranges.last_mut() {
        if last[1] == from {
            last[1] = to;
            return;
        }
    }
    ranges.push([from, to]);
}

fn finalize_ranges(text: &str, ranges: Vec<[u32; 2]>) -> Vec<[u32; 2]> {
    if ranges.is_empty() {
        return ranges;
    }
    let indent = leading_indent_utf16(text);
    let mut merged: Vec<[u32; 2]> = Vec::with_capacity(ranges.len());
    for range in ranges {
        if let Some(last) = merged.last_mut() {
            if range[0] <= last[1] + 4 {
                last[1] = range[1];
                continue;
            }
        }
        merged.push(range);
    }
    merged
        .into_iter()
        .filter_map(|[from, to]| {
            let clamped = from.max(indent);
            if to > clamped {
                Some([clamped, to])
            } else {
                None
            }
        })
        .collect()
}

/// Computes both `(removed_ranges_in_a, inserted_ranges_in_b)` in a single flat
/// `Vec<u16>` DP pass, matching `shared/diff-model.ts#changedRangesPair` identically.
pub fn changed_ranges_pair(a: &str, b: &str) -> (Vec<[u32; 2]>, Vec<[u32; 2]>) {
    let ta = tokenize(a);
    let tb = tokenize(b);
    let na = ta.len();
    let nb = tb.len();
    if na.saturating_mul(nb) > 40_000 {
        return (Vec::new(), Vec::new());
    }

    let cols = nb + 1;
    let mut table = vec![0u16; (na + 1) * cols];
    for i in (0..na).rev() {
        let ai = ta[i].kind;
        let row = i * cols;
        let next_row = (i + 1) * cols;
        for j in (0..nb).rev() {
            table[row + j] = if ai == tb[j].kind {
                table[next_row + j + 1] + 1
            } else {
                table[next_row + j].max(table[row + j + 1])
            };
        }
    }

    let mut ranges_a = Vec::new();
    let mut i = 0usize;
    let mut j = 0usize;
    while i < na {
        if j < nb && ta[i].kind == tb[j].kind {
            i += 1;
            j += 1;
        } else if j < nb && table[i * cols + (j + 1)] >= table[(i + 1) * cols + j] {
            j += 1;
        } else {
            push_range(&mut ranges_a, ta[i].utf16_start, ta[i].utf16_end);
            i += 1;
        }
    }

    let mut ranges_b = Vec::new();
    i = 0;
    j = 0;
    while j < nb {
        if i < na && tb[j].kind == ta[i].kind {
            i += 1;
            j += 1;
        } else if i < na && table[(i + 1) * cols + j] >= table[i * cols + (j + 1)] {
            i += 1;
        } else {
            push_range(&mut ranges_b, tb[j].utf16_start, tb[j].utf16_end);
            j += 1;
        }
    }

    (finalize_ranges(a, ranges_a), finalize_ranges(b, ranges_b))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn highlights_modified_identifier_and_ignores_indent() {
        let (rem, ins) = changed_ranges_pair(
            "  const oldVal = compute(a, b);",
            "  const newVal = compute(a, c);",
        );
        assert_eq!(rem, vec![[8, 14], [28, 29]]);
        assert_eq!(ins, vec![[8, 14], [28, 29]]);
    }

    #[test]
    fn handles_cjk_and_emoji_utf16_offsets() {
        let (rem, ins) = changed_ranges_pair("const x = \"😀 旧\";", "const x = \"😀 新\";");
        assert_eq!(rem, vec![[14, 15]]);
        assert_eq!(ins, vec![[14, 15]]);
    }

    #[test]
    fn respects_token_product_cap() {
        let a = "a ".repeat(250);
        let b = "b ".repeat(250);
        let (rem, ins) = changed_ranges_pair(&a, &b);
        assert!(rem.is_empty() && ins.is_empty());
    }
}
