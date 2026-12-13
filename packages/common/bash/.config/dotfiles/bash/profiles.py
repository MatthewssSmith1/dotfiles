"""Directory routing for interactive Bash. Never load configuration from a project."""
import fcntl
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import tomllib

HOME = Path.home()
ROOT = HOME / ".config/dotfiles"
LOCAL = ROOT / "local/agent-profiles.toml"
SHARED = ROOT / "agents/profiles.toml"
SOURCE = Path(__file__).resolve().parents[4] / "agents/.config/dotfiles/agents/profiles.toml"
PROFILES = ("personal", "work")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def safe(path, directory=False):
    info = path.lstat()
    require(not path.is_symlink() and info.st_uid == os.geteuid()
            and not info.st_mode & 0o022
            and (path.is_dir() if directory else path.is_file()), f"unsafe path: {path}")


def portable(path):
    return "~/" + str(path.relative_to(HOME)) if path.is_relative_to(HOME) else str(path)


def parse(text):
    data = tomllib.loads(text)
    require(data.keys() <= {"default", "directories"}, "unknown profile setting")
    if "default" in data:
        require(data["default"] in PROFILES, "invalid default")
    rules = data.get("directories", {})
    require(isinstance(rules, dict), "expected [directories]")
    result = {}
    for key, value in rules.items():
        require(value in PROFILES and key.startswith(("/", "~/")), f"invalid rule: {key}")
        path = Path(key).expanduser().resolve()
        require(path not in result, f"duplicate physical path: {path}")
        result[path] = (key, value)
    return data.get("default"), result


def load(path):
    for parent in (HOME, HOME / ".config", ROOT, path.parent):
        if os.path.lexists(parent):
            safe(parent, True)
    if path == SHARED:
        if not os.path.lexists(path):
            return ""
        require(path.is_symlink() and path.resolve(strict=True) == SOURCE, "unexpected shared target")
        path = SOURCE
    if not os.path.lexists(path):
        return ""
    safe(path)
    return path.read_text()


def replace(path, text):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False, mode="w") as tmp:
        tmp.write(text)
        if path == SOURCE:
            os.fchmod(tmp.fileno(), 0o644)
    try:
        os.replace(tmp.name, path)
    finally:
        Path(tmp.name).unlink(missing_ok=True)


def edit(path, command, profile, directory):
    original = load(path)
    default, rules = parse(original)
    target = SOURCE if path == SHARED else path
    if path == SHARED:
        require(path.is_symlink(), "apply agents before editing shared rules")
    key = "default" if command == "default" else rules.get(directory, (portable(directory),))[0]
    expected = dict(rules)
    if command == "remove":
        if directory not in rules:
            return
        del expected[directory]
    elif command == "add":
        expected[directory] = (key, profile)
    else:
        default = profile
    if (default, expected) == parse(original):
        return

    # Edit only a single scalar. Refuse unfamiliar TOML layouts rather than reformatting.
    lines = original.splitlines(keepends=True)
    is_default = command == "default"
    assignment = f'{key if is_default else json.dumps(key, ensure_ascii=False)} = "{profile}"\n'
    section = False
    for i, line in enumerate(lines):
        if line.lstrip().startswith("["):
            section = True
            continue
        if section == is_default or not line.strip() or line.lstrip().startswith("#"):
            continue
        if key in tomllib.loads(line):
            suffix = re.search(r"""["'](?:work|personal)["'](.*)$""", line)
            require(suffix, "expected a single-line profile assignment")
            comment = suffix[1]
            lines[i] = ("" if command == "remove" else assignment.rstrip()) + comment + "\n"
            break
    else:
        if is_default:
            lines.insert(0, assignment)
        else:
            if original and not original.endswith("\n"):
                lines.append("\n")
            if not section:
                lines.append("\n[directories]\n")
            lines.append(assignment)
    updated = "".join(lines)
    require(parse(updated) == (default, expected), "unsupported TOML layout")
    target.parent.mkdir(exist_ok=True, mode=0o700)
    lock = os.open(target.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX)
        require(load(path) == original, "profile file changed; retry")
        replace(target, updated)
    finally:
        os.close(lock)
    print(f"{path}: {key} → {profile or 'removed'}")


def starship():
    source = HOME / ".config/starship.toml"
    output = HOME / ".cache/dotfiles/agent-starship.toml"
    text = source.read_text()
    fmt = tomllib.loads(text).get("format", "")
    if "$directory" not in fmt or "DOTFILES_WORK" in text:
        return
    text = text.replace("$directory", "${env_var.DOTFILES_WORK}$directory", 1)
    text += '\n[env_var.DOTFILES_WORK]\nformat = "[$env_value](bold yellow) "\n'
    tomllib.loads(text)
    output.parent.mkdir(parents=True, exist_ok=True)
    if not output.exists() or output.read_text() != text:
        replace(output, text)
    print(output)


def main(args):
    if args == ["starship"]:
        return starship()
    if args and args[0] in ("add", "remove", "default"):
        command = args.pop(0)
        shared = "--shared" in args
        if shared:
            args.remove("--shared")
        profile = None if command == "remove" else (args.pop(0) if args else "")
        require(profile is None or profile in PROFILES, "expected work or personal")
        require(len(args) <= 1 and not (command == "default" and (shared or args))
                and not any(a.startswith("-") for a in args), "unexpected arguments")
        directory = Path(args[0] if args else ".").expanduser().resolve()
        return edit(SHARED if shared else LOCAL, command, profile, directory)

    require(args in ([], ["resolve"], ["list"]), "usage: agent-profile [personal|work|auto|default|list|add|remove]")
    defaults = ("personal", "fallback")
    matches = {}
    cwd = Path.cwd()
    for label, path in (("shared", SHARED), ("local", LOCAL)):
        default, rules = parse(load(path))
        if default:
            defaults = (default, label + " default")
        if args == ["list"]:
            print(f"{label} default: {default or 'inherit'}")
        for directory, (key, value) in rules.items():
            if args == ["list"]:
                print(f"{label} {key}: {value}" + (" (overrides shared)" if directory in matches else ""))
            matches[directory] = (value, f"{label}: {key}")
    if defaults[1] != "local default":
        for name in ("agent-profile", "opencode-profile"):
            legacy = LOCAL.parent / name
            if os.path.lexists(legacy):
                value = load(legacy)
                require(value in ("personal\n", "work\n"), f"invalid legacy profile: {legacy}")
                defaults = (value.strip(), f"legacy {name}; migrate with ap default {value.strip()}")
                if args == ["list"]:
                    print(defaults[1])
                break
    if args != ["list"]:
        value, reason = next((matches[p] for p in (cwd, *cwd.parents) if p in matches), defaults)
        print(value if args else f"{value} ({reason})")


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except (ValueError, OSError, RuntimeError) as error:
        sys.exit(f"agent-profile: {error}")
