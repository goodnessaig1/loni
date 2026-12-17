/**
 * Expo config plugin: builds the react-native-maps pods as static libraries on iOS.
 *
 * The app needs `useFrameworks: "static"` (Firebase), which makes every pod a framework module. The
 * react-native-maps sources import React headers that are not modular, so as frameworks they fail with
 * "include of non-modular header inside framework module" / "declaration of 'RCTViewManager' must be
 * imported from module ...". Linking just these pods as plain static libraries avoids it without
 * touching any other pod. Adds a `pre_install` hook to the generated Podfile (idempotent).
 *
 * Xcode 26 also rejects the same pattern in other pods (e.g. @livekit/react-native-webrtc), so the
 * post_install step lets pod targets include non-modular headers, the standard CocoaPods workaround,
 * and compiles fmt as C++17 (fmt 11.0 does not compile under Xcode 26 in C++20 mode).
 */
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('@expo/config-plugins');

const MARKER = '# @loni maps-static-library';
const POST_MARKER = '# @loni allow-non-modular-includes';
const POST_HOOK = `
    ${POST_MARKER}
    installer.pods_project.targets.each do |t|
      t.build_configurations.each do |bc|
        bc.build_settings['CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES'] = 'YES'
        # fmt 11.0 (React Native from source) fails Xcode 26's consteval checks under C++20.
        bc.build_settings['CLANG_CXX_LANGUAGE_STANDARD'] = 'c++17' if t.name == 'fmt'
      end
    end
    # @loni end
`;
const HOOK = `${MARKER}
pre_install do |installer|
  installer.pod_targets.each do |pod|
    if pod.name.start_with?('react-native-maps') || pod.name.start_with?('react-native-google-maps')
      def pod.build_type
        Pod::BuildType.static_library
      end
    end
  end
end
`;

function withMapsStaticLibraryIOS(config) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const podfile = path.join(cfg.modRequest.platformProjectRoot, 'Podfile');
      let contents = fs.readFileSync(podfile, 'utf8');
      if (!contents.includes(MARKER)) {
        // Top level, before the app target block, so CocoaPods registers it once.
        contents = contents.replace(/^target ['"]/m, (m) => `${HOOK}\n${m}`);
      }
      // Replace any block from an earlier run, so edits here reach an existing Podfile.
      contents = contents.replace(
        /\n *# @loni allow-non-modular-includes[\s\S]*?(# @loni end\n|end\n    end\n)/,
        '\n'
      );
      // Last thing in post_install, after react_native_post_install, so nothing resets these settings.
      contents = contents.replace(
        /(\n *react_native_post_install\([\s\S]*?\n *\)\n)/,
        `$1${POST_HOOK}`
      );
      fs.writeFileSync(podfile, contents);
      return cfg;
    },
  ]);
}

module.exports = withMapsStaticLibraryIOS;
