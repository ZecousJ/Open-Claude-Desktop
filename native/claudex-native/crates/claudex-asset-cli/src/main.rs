use claudex_core::branding::scan_js_assets_parallel;
use serde::Serialize;
use std::env;
use std::path::PathBuf;
use std::process;
use std::time::Instant;

#[derive(Serialize)]
struct ScanReport {
    dir: String,
    files: usize,
    changed_files: usize,
    total_bytes: usize,
    elapsed_ms: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    rows: Option<Vec<claudex_core::branding::AssetScanRow>>,
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    if args.is_empty() || args[0] == "-h" || args[0] == "--help" {
        eprintln!(
            "Usage: claudex-asset-cli scan-js <assets-dir> [--manifest]\n\
             Scans, brands, and SHA-256 hashes all .js files in parallel across CPU cores."
        );
        process::exit(if args.is_empty() { 2 } else { 0 });
    }
    if args[0] != "scan-js" || args.len() < 2 {
        eprintln!("Unknown command. Use: claudex-asset-cli scan-js <assets-dir> [--manifest]");
        process::exit(2);
    }
    let dir = PathBuf::from(&args[1]);
    let include_rows = args.iter().any(|a| a == "--manifest");

    let start = Instant::now();
    let rows = match scan_js_assets_parallel(&dir) {
        Ok(rows) => rows,
        Err(err) => {
            eprintln!("scan-js failed for {}: {err}", dir.display());
            process::exit(1);
        }
    };
    let elapsed_ms = start.elapsed().as_secs_f64() * 1000.0;
    let total_bytes: usize = rows.iter().map(|r| r.bytes).sum();
    let changed_files = rows.iter().filter(|r| r.changed).count();
    let report = ScanReport {
        dir: dir.display().to_string(),
        files: rows.len(),
        changed_files,
        total_bytes,
        elapsed_ms,
        rows: if include_rows { Some(rows) } else { None },
    };
    println!("{}", serde_json::to_string(&report).unwrap());
}
