/** Only `feat`, `fix`, `perf` and breaking changes make a release */
export default {
  branches: [
    "main",
    // Pre-releases, such as v1.1.0-dev.1
    { name: "develop", prerelease: "dev" },
  ],
  preset: "conventionalcommits",
  plugins: [
    "@semantic-release/commit-analyzer",
    "@semantic-release/release-notes-generator",
    [
      "@semantic-release/exec",
      {
        // Before the release is made, so that the zip is there to upload
        // biome-ignore lint/suspicious/noTemplateCurlyInString: semantic-release fills it in
        prepareCmd: "./scripts/package.sh ${nextRelease.version}",
        successCmd: "./scripts/update-stash-plugins.sh",
      },
    ],
    [
      "@semantic-release/github",
      { assets: ["dist-release/*.zip"], successComment: false, failComment: false, releasedLabels: false },
    ],
  ],
};
