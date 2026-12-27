#!/bin/sh
# Runs inside Debian on first start and after each app update.
# Lines starting with "@@" tell the setup screen which step this is.
set -eu
export DEBIAN_FRONTEND=noninteractive
NODE=node-v22.24.0-linux-arm64
NODE_SHA=2c80687029b236cb3db838be270e061391b6cee0bf32ac9aa303a3f15c405152

echo "@@ packages"
if [ ! -e /opt/setup/.packages-1 ]; then
    # apt drops root for downloads, which proot cannot do.
    echo 'APT::Sandbox::User "root";' > /etc/apt/apt.conf.d/99jettstui
    apt-get update
    apt-get install -y --no-install-recommends \
        bash-completion ca-certificates curl git less nano openssh-client procps \
        python3 python3-venv ripgrep unzip xz-utils
    apt-get clean
    touch /opt/setup/.packages-1
fi

echo "@@ node"
if [ ! -x "/opt/$NODE/bin/node" ]; then
    curl -fsSL --retry 3 -o /tmp/node.tar.xz "https://nodejs.org/dist/v22.24.0/$NODE.tar.xz"
    echo "$NODE_SHA  /tmp/node.tar.xz" | sha256sum -c -
    tar -xJf /tmp/node.tar.xz -C /opt --no-same-owner
    ln -sfn "/opt/$NODE" /opt/node
    rm /tmp/node.tar.xz
fi

echo "@@ app"
rm -rf /opt/jettstui.new
mkdir -p /opt/jettstui.new /root/projects
tar -xzf /opt/setup/source.tar.gz -C /opt/jettstui.new --no-same-owner
rm -rf /opt/jettstui
mv /opt/jettstui.new /opt/jettstui
[ -x /opt/uv/bin/uv ] || { python3 -m venv /opt/uv && /opt/uv/bin/pip install --quiet 'uv==0.14.0'; }
export UV_PYTHON=/usr/bin/python3 UV_PROJECT_ENVIRONMENT=/opt/jettstui-venv UV_NO_PROGRESS=1
cd /opt/jettstui
if ! /opt/uv/bin/uv sync --extra all --locked --no-dev; then
    # A package without a ready-made build for phones has to be compiled.
    apt-get install -y --no-install-recommends build-essential python3-dev libffi-dev
    /opt/uv/bin/uv sync --extra all --locked --no-dev
fi

cat > /usr/local/bin/jettstui <<'SH'
#!/bin/sh
exec /opt/jettstui-venv/bin/jettstui "$@"
SH
for tool in open setup-android-tools new-android-app; do
    cp "/opt/setup/$tool.sh" "/usr/local/bin/$tool"
done
ln -sf open /usr/local/bin/xdg-open
chmod 755 /usr/local/bin/jettstui /usr/local/bin/open /usr/local/bin/setup-android-tools /usr/local/bin/new-android-app
# Debian's login profile replaces PATH, so add ours after it.
echo 'export PATH="$HOME/.local/bin:/opt/node/bin:$PATH"' > /etc/profile.d/jettstui.sh
cat > /etc/motd <<'TXT'
JettsTUI Linux (Debian). Install anything with apt.
  open FILE             open a file, web address or APK on the phone
  setup-android-tools   get what is needed to build Android apps here
  new-android-app NAME  start an app; then ./run builds and installs it
TXT
grep -q /etc/motd /root/.bash_profile 2>/dev/null || cat >> /root/.bash_profile <<'SH'
[ -f ~/.bashrc ] && . ~/.bashrc
[ -f ~/.motd-seen ] || { cat /etc/motd; touch ~/.motd-seen; }
SH
rm /opt/setup/source.tar.gz
