/**
 * Expo config plugin: lets iOS pod targets include non-modular React headers.
 *
 * The app needs `useFrameworks: "static"` (Firebase), which makes every pod a framework module. Several
 * pods (@react-native-firebase/app, @livekit/react-native-webrtc) import React headers that are not
 * modular, and Xcode 26 fails them with "include of non-modular header inside framework module". The
 * standard CocoaPods workaround is CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES on the pod
 * targets. Same fix as the LONI app's withMapsStaticLibraryIOS plugin, without the maps part (this app
 * has no maps). Idempotent: an earlier block is replaced, so edits here reach an existing Podfile.
 */
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('@expo/config-plugins');

const POST_HOOK = `
    # @loni allow-non-modular-includes
    installer.pods_project.targets.each do |t|
      t.build_configurations.each do |bc|
        bc.build_settings['CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES'] = 'YES'
        # fmt 11.0 (React Native from source) fails Xcode 26's consteval checks under C++20.
        bc.build_settings['CLANG_CXX_LANGUAGE_STANDARD'] = 'c++17' if t.name == 'fmt'
      end
    end
    # @loni end
`;

function withNonModularIncludesIOS(config) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const podfile = path.join(cfg.modRequest.platformProjectRoot, 'Podfile');
      let contents = fs.readFileSync(podfile, 'utf8');
      contents = contents.replace(/\n *# @loni allow-non-modular-includes[\s\S]*?# @loni end\n/, '\n');
      // Last thing in post_install, after react_native_post_install, so nothing resets the setting.
      contents = contents.replace(/(\n *react_native_post_install\([\s\S]*?\n *\)\n)/, `$1${POST_HOOK}`);
      fs.writeFileSync(podfile, contents);
      return cfg;
    },
  ]);
}

module.exports = withNonModularIncludesIOS;
