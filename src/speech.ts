interface Recognition {
  lang: string;
  continuous: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start(): void;
}

export function bindSpeech(
  button: HTMLButtonElement,
  status: HTMLElement,
  onTranscript: (text: string) => void,
  listeningMessage = 'Listening for one announcement…',
) {
  const browser = window as Window & {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  const Recognizer = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  if (!Recognizer) {
    button.disabled = true;
    status.textContent = 'Speech recognition is unavailable in this browser. Use the text input.';
    return;
  }

  const recognition = new Recognizer();
  recognition.lang = 'en-SG';
  recognition.continuous = false;
  let heardSpeech = false;

  recognition.onstart = () => { status.textContent = listeningMessage; };
  recognition.onresult = (event) => {
    heardSpeech = true;
    onTranscript(event.results[event.resultIndex][0].transcript);
  };
  recognition.onerror = (event) => {
    heardSpeech = true;
    status.textContent = `Speech recognition stopped (${event.error}). Try again or use the text input.`;
  };
  recognition.onend = () => {
    button.disabled = false;
    if (!heardSpeech) status.textContent = 'No speech heard. Try again or use the text input.';
  };
  button.addEventListener('click', () => {
    heardSpeech = false;
    button.disabled = true;
    try {
      recognition.start();
    } catch {
      button.disabled = false;
      status.textContent = 'Could not start speech recognition. Try again or use the text input.';
    }
  });
}
