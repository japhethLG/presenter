# LibreOffice for the browser: how it is built

The app's LibreOffice (`apps/web/office.json`, `src/office/`) is LibreOffice
26.8.1.1 compiled to WebAssembly. It is built here, not downloaded from
ZetaOffice: ZetaOffice's newest build (May 2025) is LibreOffice 24.2. In that
build Impress's slideshow crashes as it starts ("memory access out of bounds"),
however it is started. In 26.8 it plays: click animations, motion paths and 2D
transitions.

## What it is

- **Recipe:** [Net-Logic/lowa-build](https://github.com/Net-Logic/lowa-build),
  commit `c43a60c`. It is LibreOffice's own WebAssembly build
  (`static/README.wasm.md`) with one patch (UI languages in the file system
  image). The recipe uses build number 2, `26.8.1.1-nl2`.
- **Pins** (the recipe's `versions.env`):
  - LibreOffice 26.8.1.1: the Document Foundation's signed source tarballs.
  - Qt 5.15.2 for WebAssembly: allotropia's fork, the one ZetaOffice uses
    (`qt5` 3d440b7, `qtbase` a320678).
  - Emscripten 4.0.10.
  - Modules: Writer, Calc, Impress. UI languages: English, French, German,
    Spanish, Italian.
- **The files:** `soffice.wasm` 166 MB, `soffice.data` 114 MB, `soffice.js`
  and its metadata. That is 55 MB brotli-compressed, about as much as
  ZetaOffice's.
- **Driven by** zetajs 1.2.0, the version the recipe's own smoke test ships.
- **Where the build is kept:** the site serves it (`office/<version>/` on
  clawd), and a copy of the finished build is kept in `builds/<version>/` (not
  in git): the engine files, their brotli copies, `build-info.json`,
  `SOURCE.txt` and the licences. The build machine itself was deleted on
  1 November 2026. To rebuild, start over from "Building it again".
  `.cache/office/<version>/`, which `tools/dev/office-files.mjs` fills from the
  site, is a working cache that may be deleted.

## Building it again

On a Mac it builds in a Linux VM, because the recipe uses Docker and reads
Linux memory statistics. Measured on 30 October 2026 on a 10-core M-series
Mac: LibreOffice 1 h 36 min, Qt 3 min.

1. **Lima** ([lima-vm/lima](https://github.com/lima-vm/lima) releases;
   `limactl` needs no Homebrew and no admin rights), started with:
   `limactl start --name=lowa --cpus=8 --memory=14 --disk=120 --vm-type=vz --mount-none template:docker-rootful`.
2. **In the VM:**
   - Add 32 GB of swap; the recipe's preflight asks for it.
   - Import the Document Foundation's signing key `C2839ECAD9408FBE9531C3E9F434A1EFAFEEAEA3`.
   - Install `python3-brotli` for its `collect` step.
   - Clone the recipe.
3. **Download the large files on the Mac and copy them in.** Long downloads
   from LibreOffice's servers stall, from the VM and from the Mac alike. They
   were fetched on the Mac with `curl --speed-time 30 --speed-limit 1000 -C -`
   and checked:
   - **The three source tarballs and their signatures:** these go in
     `work/dl/` and must match the recipe's `checksums.sha256`.
   - **Every bundled library in the source's `download.lst`:** 153 files,
     940 MB, from `https://dev-www.libreoffice.org/src/` (or `/extern/`),
     each checked against its `_SHA256SUM`. These go in `work/tarballs/`.
     The build only downloads what is missing.
   - **The Qt clone** (`git clone` plus `init-repository --module-subset=qtbase`
     at the pinned commits) goes in `work/qt5-src`. Copy it with
     `COPYFILE_DISABLE=1`, or delete the `._*` files it gains.
4. `./build.sh all`. The engine is in
   `work/src/libreoffice-26.8.1.1/workdir/installation/LibreOffice/emscripten/`.
   Copy the four `soffice.*` files into `.cache/office/<version>/`, set
   `office.json`'s version and SHA-256s, and run `node tools/dev/office-files.mjs`
   to compress them.

## Licence

- **LibreOffice** is MPL-2.0.
- **Qt for WebAssembly:** its platform plugin is GPLv3, and it is linked into
  `soffice.wasm`. So the engine as a whole is conveyed under GPLv3, and its
  complete corresponding source must be offered with it. That source is:
  - the recipe at the commit above, with its patch;
  - LibreOffice's source tarballs and the bundled libraries' tarballs listed
    in its `download.lst`;
  - allotropia's Qt at the pinned commits;
  - Emscripten 4.0.10.
- **The app's own code** is separate. It talks to the engine over
  `postMessage`, in a frame of its own.
- **The licence texts** the recipe gathers (`collect` writes `licenses/` and
  `build-info.json`) go beside the engine files in `.cache/office/<version>/`,
  with `SOURCE.txt`, which says where the source above is. The deploy copies
  the whole folder, so the site serves them at `office/<version>/`.
