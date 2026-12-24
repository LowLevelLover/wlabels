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
        packages = [
          pkgs.rustup
          pkgs.zbar # reads barcodes in the tests
          pkgs.cups # lp
        ];
      };
    };
}
