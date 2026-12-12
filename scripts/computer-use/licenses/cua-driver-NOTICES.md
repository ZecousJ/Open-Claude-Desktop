# Cua Driver: notices

Claudex packages the computer use driver **Cua Driver 0.73.3** (`cua-driver-rs`, https://github.com/trycua/cua, tag `cua-driver-rs-v0.73.3`, commit `f59b340e09a48a9bad90ef96ee5fdbe17c4c8c9a`), licensed under the MIT License. Its full license text is in `LICENSE` next to this file.

Changes made by Claudex when packaging:

- Only the standalone native `cua-driver` (macOS universal `x86_64` + `arm64`) or `cua-driver.exe` (Windows `x64` / `arm64`) executable from the upstream GitHub Release archive is installed into `resources/computer-use`.
- Optional companion artifacts from the release archive (`cua-cursor-theme`, `libcua_driver_sdk.dylib` / `cua_driver_sdk.dll`, `cua_driver_node_runtime.node`, `cua_driver_abi.h`, and Windows `cua-driver-uia.exe`) are excluded because Claudex invokes `cua-driver` directly in embedded stdio MCP mode (`cua-driver mcp --direct --embedded`).
- The upstream executable code is unchanged.
- Claudex does **not** include any AGPL-3.0 component from the Cua repository (in particular, it does not include `cua-perception`).
