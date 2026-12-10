#!/usr/bin/env bash
# CLD14 (A2) on native Linux x86-64: build the linux/amd64 Lab runtime image from the clean source commit, then replay every Mac teach record committed under
# tests/fixtures/a2-cld14/records/<name>/ inside that image (its Python 3.11 + MuJoCo 3.17.0 venv; the checkout mounted read-only, no network):
#  - the product CLI `lab-armtask.mjs replay`, with tests/fixtures/a2-cld14/tolerance.json once it is committed. Without that file the CLI refuses another platform
#    (REPLAY_PLATFORM_DIFFERS, exit 2): the expected outcome of the record-A measuring run. Exit codes are data (0 match, 1 diverged, 2 refused), never retried.
#  - scripts/a2-cld14-deviation.mjs: the per-tick difference (q, tick-mean dq as compared and instantaneous dq as observed per joint, gripper, props) for choosing the tolerance after seeing record A.
#    Exit 1 there means the run broke (e.g. PLANT_UNSTABLE) and the ticks up to that point were still written; the job then fails and no image is saved.
# The image has no git and the CLI reads <root>/.venv-mujoco: a container-only `git` stand-in answers the one path-based source query, and a .venv-mujoco symlink to the image's
# /opt/venv-mujoco is added for the run (excluded through the clone's info/exclude, removed at exit). Output: $RUNNER_TEMP/a2-cld14-native (SHA256SUMS last); the workflow saves image.tar.
# A2_CLD14_DRY_RUN=1 skips the host checks for a pipeline rehearsal on another machine: its numbers are not evidence.
set -euo pipefail
root=$(git rev-parse --show-toplevel)
cd "$root"
: "${RUNNER_TEMP:?set RUNNER_TEMP to an empty directory outside Source}"
dry=${A2_CLD14_DRY_RUN:-0}
out="$RUNNER_TEMP/a2-cld14-native"
mkdir -p "$out"
scratch=$(mktemp -d "$RUNNER_TEMP/a2-cld14-work.XXXXXXXX")
export TMPDIR="$scratch"
venv_link=0
die() { echo "$*" | tee "$out/refusal.txt" >&2; exit 1; }
finish() {
  code=$?
  if [[ $venv_link == 1 ]]; then rm -f "$root/.venv-mujoco"; fi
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
# the source commit by path (scripts/repo-identity.mjs); HEAD is only compared with it: no commit may sit on top (a Lab pin commit), so the checkout is the source commit
sha=$(node --input-type=module -e "import {sourceCommit} from './scripts/repo-identity.mjs';console.log(sourceCommit('.'))")
[[ $sha =~ ^[0-9a-f]{40}$ ]] || die 'SOURCE_COMMIT_UNREADABLE'
after=$(git rev-list --count "$sha..HEAD")
run_url=local
if [[ ${GITHUB_ACTIONS:-} == true ]]; then
  run_url="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/attempts/$GITHUB_RUN_ATTEMPT"
fi
{
  printf 'source=%s\ncommits_after_source=%s\ndry_run=%s\nrunner=%s\nrunner_arch=%s\nrunner_image=%s %s\n' "$sha" "$after" "$dry" "${RUNNER_NAME:-local}" "${RUNNER_ARCH:-local}" "${ImageOS:-local}" "${ImageVersion:-local}"
  printf 'event=%s\nref=%s\nrun=%s\nrun_attempt=%s\n' "${GITHUB_EVENT_NAME:-local}" "${GITHUB_REF:-local}" "$run_url" "${GITHUB_RUN_ATTEMPT:-local}"
  uname -a
} | tee "$out/host.txt"
records=(tests/fixtures/a2-cld14/records/*/)
[[ -e ${records[0]} ]] || die 'NO_RECORD: commit a Mac teach record under tests/fixtures/a2-cld14/records/<name>/'
[[ ! -e .venv-mujoco && ! -L .venv-mujoco ]] || die 'HOST_MUJOCO_VENV_PRESENT: the replay uses the image venv only'
if [[ $dry != 1 ]]; then
  [[ $(uname -s) == Linux && $(uname -m) == x86_64 ]] || die 'NATIVE_ARCH_REQUIRED: expected Linux x86_64'
  [[ $after == 0 ]] || die 'HEAD_IS_NOT_THE_SOURCE_COMMIT: push the branch at the source commit, not at a Lab pin commit'
  if [[ ${GITHUB_ACTIONS:-} == true ]]; then
    [[ $RUNNER_ARCH == X64 && $GITHUB_SHA == "$sha" ]] || die 'HOST_OR_SOURCE_MISMATCH'
  fi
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
if [[ $dry != 1 ]]; then
  [[ $daemon == linux/amd64 ]] || die 'NATIVE_ARCH_REQUIRED: expected linux/amd64 daemon'
  [[ $(node -p 'process.versions.node') == "$(cat .node-version)" ]] || die 'NODE_VERSION_MISMATCH'
  [[ pnpm@$(pnpm --version) == "$(node -p "require('./package.json').packageManager")" ]] || die 'PNPM_VERSION_MISMATCH'
  record install perl -e 'alarm 600; exec @ARGV' pnpm install --frozen-lockfile
fi
tag="mekoniq-lab-runtime:a2-cld14-native-$sha"
record build perl -e 'alarm 2400; exec @ARGV' deploy/lab-runtime/build.sh "$tag" --platform linux/amd64
docker image inspect "$tag" | jq -e '.[0] | {Id,Os,Architecture,revision:.Config.Labels["org.opencontainers.image.revision"]}' > "$out/image.json"
jq -e --arg sha "$sha" '.Os == "linux" and .Architecture == "amd64" and .revision == $sha and (.Id | test("^sha256:[0-9a-f]{64}$"))' "$out/image.json" >/dev/null || die 'IMAGE_STALE_OR_WRONG_ARCH'
image=$(jq -r .Id "$out/image.json")
# the record inventory as replayed, and the tolerance file when one is committed
(for r in "${records[@]}"; do (cd "$r" && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sed "s|  \./|  ${r}|"); done) > "$out/records.sha256"
tolerance=()
if [[ -f tests/fixtures/a2-cld14/tolerance.json ]]; then cp tests/fixtures/a2-cld14/tolerance.json "$out/tolerance.json"; tolerance=(--tolerance /src/tests/fixtures/a2-cld14/tolerance.json); fi
mkdir "$scratch/shim" "$out/replay"
cat > "$scratch/shim/git" <<'EOF'
#!/bin/sh
# Container-only stand-in: the image has no git. Answers scripts/repo-identity.mjs sourceCommit (computed on the host from the full history) and nothing else.
case "$*" in
  *"log -1 --format=%H -- . :(exclude)apps/lab") printf '%s\n' "$A2_CLD14_SOURCE" ;;
  *) echo "git stand-in: unsupported: $*" >&2; exit 1 ;;
esac
EOF
chmod 755 "$scratch/shim/git"
exclude=$(git rev-parse --git-path info/exclude)
mkdir -p "$(dirname "$exclude")"
grep -qx '/.venv-mujoco' "$exclude" 2>/dev/null || echo '/.venv-mujoco' >> "$exclude"
ln -s /opt/venv-mujoco .venv-mujoco
venv_link=1
guest=(docker run --rm --pull=never --platform linux/amd64 --network none --read-only --tmpfs /tmp --user "$(id -u):$(id -g)"
  -v "$root:/src:ro" -v "$out/replay:/results:rw" -v "$scratch/shim:/opt/a2-cld14-shim:ro" -w /src
  -e PATH=/opt/a2-cld14-shim:/usr/local/bin:/usr/bin:/bin -e HOME=/tmp -e PYTHONDONTWRITEBYTECODE=1 -e A2_CLD14_SOURCE="$sha"
  --entrypoint node "$image")
record guest-identity "${guest[@]}" -e "const {execFileSync:x}=require('node:child_process');console.log(JSON.stringify({platform:process.platform+'-'+process.arch,node:process.version,python:x('/opt/venv-mujoco/bin/python',['-I','-B','-c','import platform,mujoco;print(platform.machine(),platform.python_version(),mujoco.__version__)'],{encoding:'utf8'}).trim()}))"
status=0
for r in "${records[@]}"; do
  name=$(basename "$r")
  record "replay-$name" perl -e 'alarm 1800; exec @ARGV' "${guest[@]}" scripts/lab-armtask.mjs replay --record "/src/$r" --out "/results/replay-$name" ${tolerance[@]+"${tolerance[@]}"} || true
  record "deviation-$name" perl -e 'alarm 3600; exec @ARGV' "${guest[@]}" scripts/a2-cld14-deviation.mjs --record "/src/$r" --out "/results/deviation-$name" || status=1
done
rm -f .venv-mujoco
venv_link=0
[[ -z $(git status --porcelain --untracked-files=all) ]] || die 'CHECKOUT_CHANGED'
exit "$status"
