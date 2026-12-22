import 'pixi';
import 'p2';
import App from './states/App';

declare global {
  interface Window {
    app: App;
  }
}

window.app = new App()
