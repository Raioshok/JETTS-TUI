import pytest

from tools.readonly_command import is_read_only_command


@pytest.mark.parametrize("command", [
    "ls -la src",
    "cd src && ls | wc -l",
    "git status",
    "git --no-pager log --oneline -5",
    "git -C ../other diff HEAD~1 -- a.py",
    "git branch -a; git stash list",
    "grep -rn 'foo$|bar' src 2>/dev/null | head -20",
    r'grep "\bfoo;bar\b" a.txt',
    "cat a.txt 2>&1",
    "ls >/dev/null 2>&1 && echo ok",
    "find . -name '*.py' -type f",
    "sed -n '10,20p' a.py",
    "sort -rn a.txt",
    "python --version",
    "pwd\nls",
])
def test_commands_that_only_read(command):
    assert is_read_only_command(command)


@pytest.mark.parametrize("command", [
    "",
    # redirects
    "echo hi > a.txt",
    "echo hi>>a.txt",
    "ls &> a.txt",
    "echo hi >| a.txt",
    "ls > /dev/null/../a.txt",
    "ls >&3",
    "echo 1>/dev/nullx",
    "cat < a.txt",
    "< cat rm a.txt",
    "cat <<EOF > a.txt\nhi\nEOF",
    # programs that write, or are not known
    "touch a", "cp a b", "npm test", "python x.py", "tee a.txt", "curl -o a http://x", "sudo ls", "./ls", "X=1 ls",
    "ls | xargs rm", "ls | tee a.txt", "ls; touch a", "ls && touch a", "ls || touch a", "ls\ntouch a", "ls & touch a",
    # hidden programs
    "echo $(touch a)", "echo `touch a`", 'echo "$(touch a)"', 'echo "`touch a`"', "diff <(touch a) b", "(touch a)",
    "echo hi # '\ntouch a #'", "l\\s; touch a", 'echo "a\\\\"; touch a; echo "b"', "echo 'open",
    # reading programs asked to write
    "sort -o a.txt b.txt", "sort -uo a.txt b.txt", "sort --outp=a.txt b", "sort {-o,a} b", "sort '-o' a.txt b",
    "sort -\"o\" a.txt b", "sort $'-o' a b", "sort --compress-program=x a",
    "find . -delete", "find . -exec rm {} +", "find . -fprintf a x", "find . '-delete'",
    "sed -i s/a/b/ a.txt", "sed -n 'w b.txt' a.txt", "sed -n 1p -i a.txt", "sed -n 1p --in-place a.txt",
    "rg --pre ./x foo", "date -s 2020-01-01", "uniq a b",
    "git commit -m x", "git checkout .", "git branch new", "git branch -D old", "git tag v1", "git stash",
    "git remote add x y", "git config a b", "git -c core.pager=x log", "git diff --output=a.txt", "git diff --outp a.txt",
    "git log --ext-diff", "git grep -Ovim foo", "git", "git 2>/dev/null",
])
def test_everything_else_is_asked_about(command):
    assert not is_read_only_command(command)
