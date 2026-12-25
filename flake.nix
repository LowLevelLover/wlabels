{
  description = "wlabels, a label designer";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.05";

  outputs =
    { nixpkgs, ... }:
    let
      pkgs = nixpkgs.legacyPackages.x86_64-linux;
    in
    {
      devShells.x86_64-linux.default = pkgs.mkShell {
        nativeBuildInputs = [
          pkgs.pkg-config
          pkgs.wrapGAppsHook3 # collects the GSettings schemas, for file dialogs
        ];

        buildInputs = [
          pkgs.webkitgtk_4_1 # draws the window; also has WebKitWebDriver for the tests
          pkgs.gtk3
          pkgs.libsoup_3
        ];

        packages = [
          pkgs.rustup
          pkgs.zbar # reads barcodes in the tests
          pkgs.cups # lp
          pkgs.cargo-tauri
          pkgs.nodejs_24
          pkgs.cage # hidden screen for the window tests
        ];

        # The hook only collects the schemas, the shell has to hand them on.
        shellHook = ''
          export XDG_DATA_DIRS="$GSETTINGS_SCHEMAS_PATH:$XDG_DATA_DIRS"
        '';
      };
    };
}
