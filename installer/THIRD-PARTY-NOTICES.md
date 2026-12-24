# Third-party notices for EduPotato Demo MSI

The Windows demo installer bundles the following unmodified runtime components:

- **Eclipse Temurin OpenJDK 17 runtime** (jlink-generated JRE), GPLv2 with Classpath Exception.
  Source: <https://github.com/adoptium/temurin17-binaries>
- **MySQL Community Server 9.7.0** (trimmed Windows runtime, MySQL GPLv2; see `LICENSE` and related files inside the runtime archive).
  Source: <https://downloads.mysql.com/archives/community/?version=9.7.0&os=Windows>

The pinned trimmed MySQL runtime is published in this repository's pre-release
`runtime-mysql-9.7.0` as `mysql-runtime-9.7.0-win64.zip` (SHA256
`4b7e504a069b1760a96b332e84afab386f1c90c7e56840aef74d8cf82295a080`). The build workflow
downloads that asset and verifies its SHA256 before packaging the MSI.

EduPotato's own source code is licensed under the MIT License in the repository root.
