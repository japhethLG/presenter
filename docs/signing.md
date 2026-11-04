# Signing the Mac apps

The Mac builds of Presenter and Presenter Companion are signed with one
certificate of our own, **Presenter Developer**: self-signed, made on
1 November 2026 (0.7.2 is the first version signed with it). Windows builds
aren't signed: Windows SmartScreen warns the first time, as the README says.

## Why one certificate

macOS remembers what the user allowed an app (recording the screen, which
Presenter Companion needs to show PowerPoint's slideshow; controlling
PowerPoint and Word) by the app's **designated requirement**: its identifier
and who signed it. Signed with this certificate, every version has the same
one:

```
identifier "io.github.japhethlg.presenter.companion" and certificate root = H"04d992a6ed1b9e5c2304ca95ae151457036853aa"
```

So an update (`docs/architecture.md`, "updates") keeps those permissions.
Signed ad hoc, as before 0.7.2, each build was a new app to macOS: every
version asked for screen recording again.

It isn't an Apple Developer ID, so macOS doesn't vouch for the apps: a copy
downloaded from the website still asks before it first opens (right-click,
Open). Updates the apps download themselves aren't asked about (they don't
carry the browser's quarantine).

## The certificate

| | |
| - | - |
| Subject | `CN=Presenter Developer, O=Presenter (self-signed)` |
| Valid | 1 November 2026 to 27 October 2046 |
| SHA-1 (what `codesign` and the keychain show) | `04D992A6ED1B9E5C2304CA95AE151457036853AA` |
| SHA-256 | `93:1A:79:10:FC:B5:90:2E:A5:B7:3B:13:EB:48:F5:12:E2:77:34:4D:31:45:F6:24:A8:3E:D8:01:0E:E7:38:70` |
| Key | RSA 2048 |
| Use | code signing only (`extendedKeyUsage = codeSigning`, not a CA) |

## Where it is

The same files in two places, readable by the user alone (folders 700, files
600), **never in git** (`signing/` is in `.gitignore`):

- `~/.config/presenter-signing/`
- `signing/` in the project folder

| File | What it is |
| - | - |
| `key.pem` | the private key: whoever has it can sign apps macOS takes for ours |
| `cert.pem` | the certificate (public) |
| `identity.p12` | key and certificate together, for a keychain |
| `p12.pass` | the password of `identity.p12` |
| `cert.cnf` | what it was made from (`openssl req`) |

The build Mac also has it in its login keychain, with `codesign` allowed to
use it without asking.

## How the build uses it

`tools/release/package-desktop.mjs` (`signingIdentity`) looks in the keychain for
"Presenter Developer" and signs both apps with it (`codesign --force --deep
--sign <SHA-1>`); it says which as it starts ("signing with Presenter
Developer (04D992A6…)"). Without it, it signs ad hoc and says so.
`PRESENTER_SIGN_IDENTITY` names another identity by its SHA-1, or `-` for ad
hoc.

The keychain marks it "not trusted" (`security find-identity` shows
`CSSMERR_TP_NOT_TRUSTED`): it is self-signed. `codesign` signs with it all the
same, given its SHA-1, and macOS's permissions go by the designated
requirement above, not by trust. Nothing needs to be trusted, and no password
is asked.

The capture helper (`capture-window`, `tools/release/build-capture.sh`) stays signed
ad hoc: macOS counts its screen recording as the companion's, which starts it.

## Another Mac

To build there with the same signature, put the identity in its login
keychain once, from the project folder:

```sh
security import signing/identity.p12 -k ~/Library/Keychains/login.keychain-db \
  -P "$(cat signing/p12.pass)" -T /usr/bin/codesign
security find-identity -p codesigning | grep "Presenter Developer"
```

Copy `signing/` to it by hand (AirDrop, a USB stick), never through git or a
shared drive.

## Checking a build

```sh
codesign -dvv "release/apps.noindex/Presenter Companion-darwin-arm64/Presenter Companion.app" 2>&1 | grep Authority
# Authority=Presenter Developer
codesign -dr - "release/apps.noindex/Presenter Companion-darwin-arm64/Presenter Companion.app"
# designated => identifier "…" and certificate root = H"04d992a6…"
```

## If it is lost, or must be replaced

- Lost (both copies, and the keychain): make a new one the same way
  (`openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem
  -days 7300 -config cert.cnf`, then `openssl pkcs12 -export … -legacy` and
  `security import` as above). The next version is signed differently:
  macOS asks each user for screen recording once more, then never again.
  Updates still work; nothing else changes.
- Leaked: someone could sign an app macOS treats as ours, keeping its
  permissions. Make a new one as above, remove the old one from the keychain
  (`security delete-identity -Z 04D992A6ED1B9E5C2304CA95AE151457036853AA`),
  release, and delete every copy of the old files.
- Expires on 27 October 2046: replace it before then, as above.

## Keeping it safe

- Never commit `signing/`, never attach it to an issue or a message, and
  leave it out when the project folder is copied, zipped or shared.
- The website never gets it: `tools/release/deploy.sh` copies only the web build, the
  LibreOffice files and the downloads.
