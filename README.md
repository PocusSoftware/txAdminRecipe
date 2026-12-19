# Pocus txAdmin recipes

Full installs the framework and 22 active addons. Minimal installs the core alone. Both pin immutable Git commits. Both recipes must use the same framework commit. Full is the source of the 22 add-on revisions. The archived native provider is excluded.

Use the standard txAdmin Remote URL Template once all referenced GitHub archives are public. Private GitHub archives need authenticated access. Never put tokens or server licenses in the recipe files.

## Check the recipes

Run `bun check.mjs` to check the task lists and server configuration. For a complete local installation check, run `bun check.mjs ../pocus_framework` with Git and tar installed. The checker reads the pinned Git objects from the local framework and sibling `pocus_addons/<name>` checkouts. Fetch the referenced branches first. Local modifications are excluded. The checker rejects symlinks, submodules, local test files and the workspace helper in pinned commits.

To keep the verified private installs, pass a new destination directory as the second argument, for example `bun check.mjs ../pocus_framework ../test-install`. Use the full or minimal directory as server data. Replace the server license placeholder and review the endpoints and slot count before starting. Never commit the output.
