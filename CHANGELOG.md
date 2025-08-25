# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2025-08-25

### Added
- Support for pasting multiple dividers at once — all referenced files are loaded automatically.

### Changed
- Loading a single file into a canvas no longer resets unsaved changes.

### Fixed
- Dividers with extra content after the filename are now skipped instead of trying to load incorrectly.

## [0.0.5] - 2025-08-20

### Added
- Initial working version with `.mf` file support.
- Editing through the canvas writes changes back to original files.
- Auto-sync with external file changes.
- File rename handling (copy vs. load).