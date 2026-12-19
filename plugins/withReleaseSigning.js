// Release signing for the generated android/ project (android/ is not in git; prebuild rewrites it).
//
// The keystore and its passwords never live in the repo. Gradle reads them, in this order, from:
//   -P flags, ~/.gradle/gradle.properties, ORG_GRADLE_PROJECT_* env vars (all via findProperty),
//   then plain environment variables of the same name:
//     FNIX_UPLOAD_STORE_FILE      absolute path to the .jks/.keystore
//     FNIX_UPLOAD_STORE_PASSWORD
//     FNIX_UPLOAD_KEY_ALIAS
//     FNIX_UPLOAD_KEY_PASSWORD
// Without FNIX_UPLOAD_STORE_FILE the release build is left unsigned (app-release-unsigned.apk),
// so a release APK is never silently signed with the shared debug key.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// @generated fnix-release-signing';

const SNIPPET = `
${MARKER}
def fnixSigningValue = { String name -> findProperty(name) ?: System.getenv(name) }
def fnixStoreFile = fnixSigningValue('FNIX_UPLOAD_STORE_FILE')
def fnixBuildsRelease = gradle.startParameter.taskNames.any { it.toLowerCase().contains('release') }
android {
    if (fnixStoreFile) {
        def missing = ['FNIX_UPLOAD_STORE_PASSWORD', 'FNIX_UPLOAD_KEY_ALIAS', 'FNIX_UPLOAD_KEY_PASSWORD']
            .findAll { !fnixSigningValue(it) }
        if (!missing.isEmpty()) {
            throw new GradleException("Release signing: FNIX_UPLOAD_STORE_FILE is set but \${missing.join(', ')} is not")
        }
        if (!file(fnixStoreFile).exists()) {
            throw new GradleException("Release signing: keystore not found at \${fnixStoreFile}")
        }
        signingConfigs {
            release {
                storeFile file(fnixStoreFile)
                storePassword fnixSigningValue('FNIX_UPLOAD_STORE_PASSWORD')
                keyAlias fnixSigningValue('FNIX_UPLOAD_KEY_ALIAS')
                keyPassword fnixSigningValue('FNIX_UPLOAD_KEY_PASSWORD')
            }
        }
        buildTypes.release.signingConfig = signingConfigs.release
    } else {
        buildTypes.release.signingConfig = null
        if (fnixBuildsRelease) {
            logger.warn('Release signing: FNIX_UPLOAD_STORE_FILE is not set, building an UNSIGNED release APK')
        }
    }
}
`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error('withReleaseSigning: expected android/app/build.gradle in Groovy');
    }
    if (!cfg.modResults.contents.includes(MARKER)) {
      cfg.modResults.contents += SNIPPET;
    }
    return cfg;
  });
};
