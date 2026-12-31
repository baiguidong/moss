# Bob binaries

This directory vendors the Bob `v1.4` release used by Moss packaging. The
desktop build copies the binary for its target platform from here and does not
download Bob during a build.

| Target | File | SHA-256 |
| --- | --- | --- |
| `darwin-arm64` | `darwin-arm64/bob` | `5b0856df44a9b0b3c1d0c03f1945a4eb114a3623a3dbff65cfbad150027b240d` |
| `darwin-x64` | `darwin-x64/bob` | `53772c83c162aae5d5977fa398278ce26d11c84716a29828ba7f18d64e1c0a4c` |
| `linux-x64` | `linux-x64/bob` | `2a3dd9dfe9662a1d1102e6c570ca616c8ec1fc40fb0a387c3bdc3e0955964b2f` |
| `win32-x64` | `win32-x64/bob.exe` | `086e0b3cc08ebcf2597b311156ff30740c5593369c40c788a454b9f40fee518a` |

Source release: https://github.com/Bndrwe/bob/releases/tag/v1.4

When updating Bob, replace the binaries, update the table, and verify every
hash before packaging.
