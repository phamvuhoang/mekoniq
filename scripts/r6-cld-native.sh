#!/usr/bin/env bash
# CLD07 + CLD09 (R6) on native Linux x86-64: build the linux/amd64 Lab runtime image from the clean source commit and run tests/integration/r6-container.test.ts against it
# (sample venue admitted, Serve + venue compiled and reported in the image; no IFC importer in the image, an IFC body refused). The runner has no IR-SIM venv, so the test records
# the image's digests and the Mac import compares them with the host. Run from a full-history checkout whose HEAD is the source commit. Output: $RUNNER_TEMP/r6-cld-native (SHA256SUMS last).
set -euo pipefail
root=$(git rev-parse --show-toplevel)
cd "$root"
: "${RUNNER_TEMP:?set RUNNER_TEMP to an empty directory outside Source}"
out="$RUNNER_TEMP/r6-cld-native"
mkdir -p "$out"
scratch=$(mktemp -d "$RUNNER_TEMP/r6-work.XXXXXXXX")
export TMPDIR="$scratch"
die() { echo "$*" | tee "$out/refusal.txt" >&2; exit 1; }
finish() {
  code=$?
  printf '%s\n' "$code" > "$out/qualification-exit.txt"
  (cd "$out" && find . -type f ! -name SHA256SUMS -print0 | LC_ALL=C sort -z | xargs -0 sha256sum > SHA256SUMS)
}
trap finish EXIT
record() {
  local name=$1 results
  shift
  set +e
  "$@" 2>&1 | tee "$out/$name.log"
  results=("${PIPESTATUS[@]}")
  set -e
  printf '%s\n' "${results[0]}" > "$out/$name-exit.txt"
  if [[ ${results[0]} != 0 ]]; then return "${results[0]}"; fi
  return "${results[1]}"
}
head=$(git rev-parse HEAD)
sha=$(git log -1 --format=%H -- . ':(exclude)apps/lab')
run_url=local
if [[ ${GITHUB_ACTIONS:-} == true ]]; then
  run_url="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/attempts/$GITHUB_RUN_ATTEMPT"
fi
{
  printf 'source=%s\nhead=%s\nrunner=%s\nrunner_arch=%s\nrunner_image=%s %s\n' "$sha" "$head" "${RUNNER_NAME:-local}" "${RUNNER_ARCH:-local}" "${ImageOS:-local}" "${ImageVersion:-local}"
  printf 'event=%s\nref=%s\nrun=%s\nrun_attempt=%s\n' "${GITHUB_EVENT_NAME:-local}" "${GITHUB_REF:-local}" "$run_url" "${GITHUB_RUN_ATTEMPT:-local}"
  uname -a
} | tee "$out/host.txt"
[[ $(uname -s) == Linux && $(uname -m) == x86_64 ]] || die 'NATIVE_ARCH_REQUIRED: expected Linux x86_64'
[[ $head == "$sha" ]] || die 'HEAD_IS_NOT_THE_SOURCE_COMMIT: push the branch at the source commit, not at a Lab pin commit'
if [[ ${GITHUB_ACTIONS:-} == true ]]; then
  [[ $RUNNER_ARCH == X64 && $GITHUB_SHA == "$head" ]] || die 'HOST_OR_SOURCE_MISMATCH'
fi
[[ -z $(git status --porcelain --untracked-files=all) ]] || die 'DIRTY_SOURCE_TREE'
endpoint=$(bash scripts/r4-cld02-docker-host.sh) || die 'LOCAL_DOCKER_DAEMON_REQUIRED'
unset DOCKER_CONTEXT
export DOCKER_HOST="$endpoint"
daemon=$(docker version --format '{{.Server.Os}}/{{.Server.Arch}}')
{
  printf 'docker_endpoint=%s\ndaemon=%s\n' "$endpoint" "$daemon"
  docker version --format 'docker_server={{.Server.Version}} docker_client={{.Client.Version}}'
  node --version
  pnpm --version
} | tee -a "$out/host.txt"
[[ $daemon == linux/amd64 ]] || die 'NATIVE_ARCH_REQUIRED: expected linux/amd64 daemon'
[[ $(node -p 'process.versions.node') == "$(cat .node-version)" ]] || die 'NODE_VERSION_MISMATCH'
[[ pnpm@$(pnpm --version) == "$(node -p "require('./package.json').packageManager")" ]] || die 'PNPM_VERSION_MISMATCH'
[[ ! -e .venv-irsim ]] || die 'HOST_IRSIM_PRESENT: the native run records the image only'

record install perl -e 'alarm 600; exec @ARGV' pnpm install --frozen-lockfile
tag="mekoniq-lab-runtime:r6-cld-native-$sha"
record build perl -e 'alarm 1200; exec @ARGV' deploy/lab-runtime/build.sh "$tag" --platform linux/amd64
docker image inspect "$tag" | jq -e '.[0] | {Id,Os,Architecture,revision:.Config.Labels["org.opencontainers.image.revision"]}' > "$out/image.json"
jq -e --arg sha "$sha" '.Os == "linux" and .Architecture == "amd64" and .revision == $sha and (.Id | test("^sha256:[0-9a-f]{64}$"))' "$out/image.json" >/dev/null || die 'IMAGE_STALE_OR_WRONG_ARCH'
mkdir "$out/container"
record container perl -e 'alarm 1800; exec @ARGV' env LAB_CONTAINER_IMAGE="$tag" LAB_CLD07_OUT="$out/container/cld07.json" \
  node node_modules/vitest/vitest.mjs run tests/integration/r6-container.test.ts --reporter=default --reporter=json --outputFile="$out/container/test.json"
[[ -z $(git status --porcelain --untracked-files=all) ]] || die 'CHECKOUT_CHANGED'
jq -e '.numPassedTests == 1 and .numFailedTests == 0 and .numPendingTests == 0' "$out/container/test.json" >/dev/null || die 'CONTAINER_TEST_NOT_PASSED'
