{ pkgs, ... }:

{
  # https://devenv.sh/packages/
  packages = [
    pkgs.git
    pkgs.go-task
  ];

  # https://devenv.sh/languages/
  languages.javascript = {
    enable = true;
    package = pkgs.nodejs_22;
  };

  # https://devenv.sh/scripts/
  scripts.dev.exec = "npm run dev";
  scripts.build.exec = "npm run build";
  scripts.lint.exec = "npm run lint";
  scripts.test.exec = "npm run test";
  scripts.fix.exec = "npm run fix-lint";

  # https://devenv.sh/tasks/
  # Equivalent to the old Devbox init_hook that ran `npm install` on shell entry.
  tasks."npm:install" = {
    exec = "npm install";
    before = [ "devenv:enterShell" ];
  };

  # https://devenv.sh/basics/
  enterShell = ''
    echo "raycast-todo devenv ready (node $(node --version), task $(task --version))"
  '';
}
