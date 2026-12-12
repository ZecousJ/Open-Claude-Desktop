use ignore::gitignore::{Gitignore, GitignoreBuilder};
use serde::{Deserialize, Serialize};
use std::collections::{HashSet, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};

/// Folders `@` never walks into: dependencies, build output, VCS data.
pub const SKIPPED_FOLDERS: &[&str] = &[
    ".git",
    ".hg",
    ".svn",
    "node_modules",
    ".next",
    ".turbo",
    ".cache",
    "dist",
    "build",
    "out",
    "coverage",
    "__pycache__",
    ".venv",
    "venv",
    "target",
    "DerivedData",
    "Pods",
];

pub const DEFAULT_MAX_ENTRIES: usize = 20_000;
pub const DEFAULT_MAX_DEPTH: usize = 12;
pub const DEFAULT_MAX_RESULTS: usize = 50;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MentionEntry {
    pub path: String,
    pub kind: String, // "file" | "folder"
}

fn load_gitignore(root: &Path) -> Option<Gitignore> {
    let gi_path = root.join(".gitignore");
    if !gi_path.is_file() {
        return None;
    }
    let mut builder = GitignoreBuilder::new(root);
    let _ = builder.add(gi_path);
    builder.build().ok()
}

/// Lists every file and folder under `root`, relative (forward-slash).
/// Mirrors `electron/engine/composer-files.ts#listFolder` security invariants:
/// - Symlinks are listed only when they resolve inside canonical `root`, and never walked into.
/// - Directories swapped for symlinks mid-walk are rejected via `canonicalize`.
/// - Skips `SKIPPED_FOLDERS` and optionally respects root `.gitignore`.
pub fn list_folder(
    root: &Path,
    max_entries: usize,
    max_depth: usize,
    respect_gitignore: bool,
) -> std::io::Result<Vec<MentionEntry>> {
    let real = fs::canonicalize(root)?;
    let skipped: HashSet<&str> = SKIPPED_FOLDERS.iter().copied().collect();
    let gitignore = if respect_gitignore {
        load_gitignore(&real)
    } else {
        None
    };

    let mut found = Vec::with_capacity(max_entries.min(4096));
    let mut queue: VecDeque<(String, usize)> = VecDeque::new();
    queue.push_back((String::new(), 0));

    while let Some((relative, depth)) = queue.pop_front() {
        if found.len() >= max_entries {
            break;
        }
        let folder: PathBuf = if relative.is_empty() {
            real.clone()
        } else {
            let candidate = real.join(&relative);
            match fs::canonicalize(&candidate) {
                Ok(resolved) if resolved.starts_with(&real) => resolved,
                _ => continue,
            }
        };

        let read_dir = match fs::read_dir(&folder) {
            Ok(rd) => rd,
            Err(_) => continue,
        };

        let mut entries: Vec<(String, fs::FileType)> = Vec::new();
        for item in read_dir.flatten() {
            if let (Ok(name), Ok(ft)) = (item.file_name().into_string(), item.file_type()) {
                entries.push((name, ft));
            }
        }
        entries.sort_by(|a, b| a.0.cmp(&b.0));

        for (name, ft) in entries {
            if found.len() >= max_entries {
                break;
            }
            let child_rel = if relative.is_empty() {
                name.clone()
            } else {
                format!("{relative}/{name}")
            };

            if ft.is_symlink() {
                let target_path = real.join(&child_rel);
                if let Ok(resolved) = fs::canonicalize(&target_path) {
                    if resolved.starts_with(&real) {
                        if let Ok(meta) = fs::metadata(&resolved) {
                            let is_dir = meta.is_dir();
                            if let Some(gi) = &gitignore {
                                if gi.matched(&resolved, is_dir).is_ignore() {
                                    continue;
                                }
                            }
                            found.push(MentionEntry {
                                path: child_rel,
                                kind: if is_dir {
                                    "folder".to_string()
                                } else {
                                    "file".to_string()
                                },
                            });
                        }
                    }
                }
                continue;
            }

            if ft.is_dir() {
                if skipped.contains(name.as_str()) {
                    continue;
                }
                if let Some(gi) = &gitignore {
                    if gi.matched(folder.join(&name), true).is_ignore() {
                        continue;
                    }
                }
                found.push(MentionEntry {
                    path: child_rel.clone(),
                    kind: "folder".to_string(),
                });
                if depth + 1 < max_depth {
                    queue.push_back((child_rel, depth + 1));
                }
            } else if ft.is_file() {
                if let Some(gi) = &gitignore {
                    if gi.matched(folder.join(&name), false).is_ignore() {
                        continue;
                    }
                }
                found.push(MentionEntry {
                    path: child_rel,
                    kind: "file".to_string(),
                });
            }
        }
    }

    Ok(found)
}

#[inline]
fn ascii_subsequence(haystack: &[u8], needle: &[u8]) -> bool {
    let mut idx = 0usize;
    let n = needle.len();
    for &b in haystack {
        if b == needle[idx] {
            idx += 1;
            if idx == n {
                return true;
            }
        }
    }
    false
}

#[inline]
fn score_path(path: &str, search: &str, search_is_ascii: bool, search_chars: &[char]) -> Option<u8> {
    if search.is_empty() {
        return Some(if path.contains('/') { 1 } else { 0 });
    }
    if search_is_ascii && path.is_ascii() {
        let lower = path.to_ascii_lowercase();
        let name = match lower.rfind('/') {
            Some(pos) => &lower[pos + 1..],
            None => lower.as_str(),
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
        if ascii_subsequence(lower.as_bytes(), search.as_bytes()) {
            return Some(3);
        }
        return None;
    }

    let lower = path.to_lowercase();
    let name = match lower.rfind('/') {
        Some(pos) => &lower[pos + 1..],
        None => lower.as_str(),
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
    let mut idx = 0usize;
    let n = search_chars.len();
    for ch in lower.chars() {
        if idx < n && ch == search_chars[idx] {
            idx += 1;
            if idx == n {
                return Some(3);
            }
        }
    }
    None
}

/// Ranks mention entries identically to `electron/engine/composer-files.ts#rankMentions`
/// and returns indices into `paths` (up to `max_results`), avoiding copying 20,000 strings across FFI.
pub fn rank_mention_indices(paths: &[&str], query: &str, max_results: usize) -> Vec<u32> {
    if max_results == 0 || paths.is_empty() {
        return Vec::new();
    }
    let search = query.to_lowercase().replace('\\', "/");
    let search_is_ascii = search.is_ascii();
    let search_chars: Vec<char> = if search_is_ascii {
        Vec::new()
    } else {
        search.chars().collect()
    };

    let mut scored: Vec<(u8, usize, u32)> = Vec::with_capacity(paths.len().min(512));
    for (i, &p) in paths.iter().enumerate() {
        if let Some(score) = score_path(p, &search, search_is_ascii, &search_chars) {
            let utf16_len = if p.is_ascii() {
                p.len()
            } else {
                p.encode_utf16().count()
            };
            scored.push((score, utf16_len, i as u32));
        }
    }

    let cmp = |a: &(u8, usize, u32), b: &(u8, usize, u32)| {
        a.0.cmp(&b.0)
            .then_with(|| a.1.cmp(&b.1))
            .then_with(|| {
                let pa = paths[a.2 as usize];
                let pb = paths[b.2 as usize];
                pa.to_lowercase().cmp(&pb.to_lowercase()).then_with(|| pa.cmp(pb))
            })
    };

    if scored.len() > max_results {
        scored.select_nth_unstable_by(max_results, cmp);
        scored.truncate(max_results);
    }
    scored.sort_by(cmp);
    scored.into_iter().map(|(_, _, idx)| idx).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::symlink;

    #[test]
    fn ranks_in_exact_tier_order() {
        let paths = vec![
            "docs/app-notes.md",
            "src/App.tsx",
            "lib/xapp.ts",
            "src/a_p_p.ts",
            "unrelated.txt",
        ];
        let indices = rank_mention_indices(&paths, "app", 50);
        let ordered: Vec<&str> = indices.iter().map(|&i| paths[i as usize]).collect();
        assert_eq!(
            ordered,
            vec!["src/App.tsx", "docs/app-notes.md", "lib/xapp.ts", "src/a_p_p.ts"]
        );
    }

    #[test]
    fn empty_query_puts_root_files_first() {
        let paths = vec!["src/a.ts", "README.md", "b.txt"];
        let indices = rank_mention_indices(&paths, "", 50);
        let ordered: Vec<&str> = indices.iter().map(|&i| paths[i as usize]).collect();
        assert_eq!(ordered, vec!["b.txt", "README.md", "src/a.ts"]);
    }

    #[test]
    fn list_folder_respects_symlink_boundary_and_gitignore() {
        let tmp = std::env::temp_dir().join(format!("claudex-rs-mentions-{}", std::process::id()));
        let outside = std::env::temp_dir().join(format!("claudex-rs-outside-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        let _ = fs::remove_dir_all(&outside);
        fs::create_dir_all(tmp.join("src")).unwrap();
        fs::create_dir_all(tmp.join("node_modules/pkg")).unwrap();
        fs::create_dir_all(&outside).unwrap();
        fs::write(tmp.join(".gitignore"), "ignored.log\n").unwrap();
        fs::write(tmp.join("ignored.log"), "secret").unwrap();
        fs::write(tmp.join("src/App.tsx"), "").unwrap();
        fs::write(tmp.join("node_modules/pkg/index.js"), "").unwrap();
        fs::write(outside.join("escape.txt"), "").unwrap();
        symlink(&outside, tmp.join("escape")).unwrap();
        symlink(tmp.join("src/App.tsx"), tmp.join("app-link.tsx")).unwrap();

        let entries = list_folder(&tmp, DEFAULT_MAX_ENTRIES, DEFAULT_MAX_DEPTH, true).unwrap();
        let listed: Vec<&str> = entries.iter().map(|e| e.path.as_str()).collect();
        assert!(listed.contains(&"src/App.tsx"));
        assert!(listed.contains(&"app-link.tsx"));
        assert!(!listed.iter().any(|p| p.starts_with("escape")));
        assert!(!listed.iter().any(|p| p.starts_with("node_modules")));
        assert!(!listed.contains(&"ignored.log"));

        let _ = fs::remove_dir_all(&tmp);
        let _ = fs::remove_dir_all(&outside);
    }
}
