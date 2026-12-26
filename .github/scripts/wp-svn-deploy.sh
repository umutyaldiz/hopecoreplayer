#!/usr/bin/env bash
# WordPress.org SVN: built zip → trunk + tags/<version>, .wordpress-org → assets. DRY_RUN=1 only prints the changes.
# RELEASE_DIR: checkout of the release tag (zip + version); assets come from the current checkout.
set -euo pipefail

SLUG=hopecoreplayer
SVN_URL="https://plugins.svn.wordpress.org/${SLUG}"
PLUGIN_DIR=packages/wordpress
ROOT=$(pwd)
RELEASE="${ROOT}/${RELEASE_DIR:-.}/${PLUGIN_DIR}"
VERSION=$(sed -n 's/^ \* Version:[[:space:]]*//p' "${RELEASE}/hopecoreplayer.php" | tr -d '\r')
ZIP="${RELEASE}/dist/${SLUG}-${VERSION}.zip"
WORK=$(mktemp -d)

# Release tag (v1.2.3) must match the plugin version.
if [[ -n "${TAG:-}" && "${TAG#v}" != "${VERSION}" ]]; then
    echo "::error::Tag ${TAG} does not match plugin version ${VERSION}"
    exit 1
fi
[[ -f "${ZIP}" ]] || { echo "::error::${ZIP} not found (run npm run build:wp)"; exit 1; }

command -v svn >/dev/null || { sudo apt-get update -qq && sudo apt-get install -y -qq subversion >/dev/null; }

unzip -q "${ZIP}" -d "${WORK}/build"
svn checkout --depth immediates "${SVN_URL}" "${WORK}/svn" >/dev/null
cd "${WORK}/svn"
svn update --set-depth infinity trunk assets >/dev/null

# Version already released: only the page assets (banner, icon, screenshots) are updated.
EXISTS=0
svn ls "${SVN_URL}/tags/${VERSION}" >/dev/null 2>&1 && EXISTS=1

[[ "${EXISTS}" == "1" ]] || rsync -rc --delete "${WORK}/build/${SLUG}/" trunk/
rsync -rc --delete "${ROOT}/${PLUGIN_DIR}/.wordpress-org/" assets/

svn add --force --quiet trunk assets
svn status | awk '/^!/ {print substr($0, 9)}' | while IFS= read -r f; do svn rm --quiet "$f"; done

# Images open in the browser instead of downloading.
for ext in png:image/png jpg:image/jpeg gif:image/gif svg:image/svg+xml; do
    find assets -name "*.${ext%%:*}" -exec svn propset --quiet svn:mime-type "${ext#*:}" {} +
done

[[ "${EXISTS}" == "1" ]] && echo "tags/${VERSION} already on WordPress.org — assets only." || svn cp trunk "tags/${VERSION}" --quiet
if [[ -z "$(svn status)" ]]; then
    echo "Nothing to change."
    exit 0
fi
svn status

if [[ "${DRY_RUN:-0}" == "1" ]]; then
    echo "Dry run: ${VERSION} not committed."
    exit 0
fi
MSG=$([[ "${EXISTS}" == "1" ]] && echo "Update assets" || echo "Release ${VERSION}")
svn commit -m "${MSG}" --non-interactive --no-auth-cache --username "${SVN_USERNAME}" --password "${SVN_PASSWORD}"
echo "Released ${VERSION}: https://wordpress.org/plugins/${SLUG}/"
