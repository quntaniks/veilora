const {
  withAppBuildGradle,
  withGradleProperties,
  withProjectBuildGradle,
} = require("expo/config-plugins");

/**
 * Ensures Expo prebuild produces a reproducible Android project capable of
 * extracting and executing the bundled OpenVPN native binary (libovpnexec.so).
 */
function withVeiloraVpn(config) {
  config = withGradleProperties(config, (cfg) => {
    const props = cfg.modResults;
    const upsert = (key, value) => {
      const existing = props.find((item) => item.type === "property" && item.key === key);
      if (existing) {
        existing.value = value;
      } else {
        props.push({ type: "property", key, value });
      }
    };
    upsert("expo.useLegacyPackaging", "true");
    return cfg;
  });

  config = withProjectBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;
    const snippet = `
subprojects { subproject ->
  subproject.plugins.withId("com.android.library") {
    subproject.android.buildToolsVersion = rootProject.ext.buildToolsVersion
  }
}
`;
    if (!contents.includes("subproject.android.buildToolsVersion")) {
      contents = contents + "\n" + snippet;
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  config = withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes("buildStagingDirectory")) {
      const marker = "\nandroid {";
      const idx = contents.indexOf(marker);
      if (idx !== -1) {
        const snippet = `
    if (System.getProperty("os.name").toLowerCase().contains("windows")) {
        externalNativeBuild {
            cmake {
                buildStagingDirectory = file(System.getenv("VEILORA_CXX_DIR") ?: "\${System.getProperty('java.io.tmpdir')}/vcxx")
            }
        }
    }
`;
        contents = contents.slice(0, idx + marker.length) + snippet + contents.slice(idx + marker.length);
      }
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  return config;
}

module.exports = withVeiloraVpn;
