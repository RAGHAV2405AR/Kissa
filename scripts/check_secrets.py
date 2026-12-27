"""Check staged files and committed snapshots for common credential leaks."""
import re
import subprocess
import sys
from pathlib import PurePosixPath


ASSIGNMENT = re.compile(
    r'''(?im)^[ \t]*(?:export[ \t]+)?["']?(?:[\w.-]*(?:API[_-]?(?:KEY|TOKEN)|SERVICE[_-]?ROLE[_-]?KEY|HF[_-]?TOKEN|RENDER[_-]?KEY|PASSWORD|SECRET|(?:ACCESS|DEPLOY)[_-]?TOKEN))[\w.-]*["']?[ \t]*[:=][ \t]*["']?([A-Za-z0-9_./+=-]{12,})'''
)
TOKEN = re.compile(r"ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|(?:sk[-_]|rk_live_)[A-Za-z0-9_-]{16,}|AIza[A-Za-z0-9_-]{30,}|cfut_[A-Za-z0-9_-]{30,}|hf_[A-Za-z0-9]{25,}|0x4AAAA[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----")
PLACEHOLDERS = {"your_api_key", "your_api_key_here", "replace_me", "changeme"}


def git(*args: str) -> bytes:
    return subprocess.check_output(["git", *args])


def check_path(path: str, data: bytes) -> str | None:
    parts = PurePosixPath(path).parts
    if any(part == ".env" or (part.startswith(".env.") and part != ".env.example") or part == ".dev.vars" or part.startswith(".dev.vars.") for part in parts):
        return "private environment file or folder"
    if path.endswith(".env.example"):
        for line in data.decode("utf-8-sig", errors="replace").splitlines():
            name, separator, value = line.partition("=")
            if separator and re.search(r"KEY|TOKEN|PASSWORD|SECRET", name, re.I) and value.strip():
                return "credential field in example must be empty"
    if b"\x00" in data:
        return None
    text = data.decode("utf-8-sig", errors="replace")
    if TOKEN.search(text) or any(match.group(1).lower() not in PLACEHOLDERS for match in ASSIGNMENT.finditer(text)):
        return "possible hardcoded credential"
    return None


def scan(paths: list[str], revision: str) -> bool:
    clean = True
    for path in paths:
        data = git("show", f"{revision}:{path}")
        reason = check_path(path, data)
        if reason:
            print(f"Secret check blocked {path}: {reason}", file=sys.stderr)
            clean = False
    return clean


def main() -> int:
    if len(sys.argv) == 1:
        paths = git("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z").decode().split("\0")
        return 0 if scan([path for path in paths if path], "") else 1

    clean = True
    for revision in sys.argv[1:]:
        paths = git("ls-tree", "-r", "--name-only", "-z", revision).decode().split("\0")
        clean = scan([path for path in paths if path], revision) and clean
    return 0 if clean else 1


if __name__ == "__main__":
    raise SystemExit(main())
