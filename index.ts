// Must be the very first import: react-native-gesture-handler (a victory-native dependency)
// needs to register its native event listeners before anything else touches the RN bridge.
import 'react-native-gesture-handler';
import { registerRootComponent } from 'expo';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
