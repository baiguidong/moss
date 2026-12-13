// Installed by WorkspaceActivity in the top-level Moss workspace document.
(token, origin) => {
  if (window !== window.top || location.origin !== origin || !/^\/m\/?$/.test(location.pathname)) return;
  function connect(event) {
    if (event.data !== token || event.ports.length !== 1) return;
    window.removeEventListener('message', connect);
    const port = event.ports[0];
    const send = (type, fields = {}) => port.postMessage(JSON.stringify({ type, ...fields }));
    let speechId = 0;
    let utterance;
    let downloadReply;
    let saving = false;
    port.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.type === 'download') {
        downloadReply?.(message);
        downloadReply = undefined;
      } else if (message.id === speechId && utterance) {
        const current = utterance;
        if (message.type !== 'start') utterance = undefined;
        current['on' + message.type]?.();
      }
    };
    window.mossAndroidSpeech = {
      speak(value) {
        utterance = value;
        send('speak', { id: ++speechId, text: value.text, lang: value.lang });
      },
      cancel() {
        utterance = undefined;
        speechId++;
        send('cancelSpeech');
      },
    };
    window.dispatchEvent(new Event('moss-android-speech-ready'));

    function request(type, fields) {
      return new Promise((resolve, reject) => {
        downloadReply = message => message.ok ? resolve() : reject(new Error(message.canceled ? 'canceled' : 'write failed'));
        send(type, fields);
      });
    }
    async function save(link, url) {
      saving = true;
      let reader;
      try {
        const response = await fetch(url, { credentials: 'same-origin', redirect: 'error' });
        if (!response.ok || !response.body) throw new Error('File unavailable');
        let name = link.download || url.searchParams.get('path')?.split('/').pop() || 'download';
        const encoded = /filename\*=UTF-8''([^;]+)/i.exec(response.headers.get('Content-Disposition') || '');
        if (encoded && !link.download) name = decodeURIComponent(encoded[1]);
        await request('begin', { name, mime: response.headers.get('Content-Type')?.split(';')[0] });
        reader = response.body.getReader();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          // Wait for each disk write before sending more data through WebView's string-only port.
          for (let offset = 0; offset < value.length; offset += 32768) {
            const bytes = value.subarray(offset, offset + 32768);
            await request('chunk', { data: btoa(String.fromCharCode(...bytes)) });
          }
        }
        await request('finish');
      } catch (error) {
        await reader?.cancel().catch(() => {});
        if (error.message !== 'canceled') send('abort');
      } finally {
        saving = false;
      }
    }
    document.addEventListener('click', event => {
      const link = event.target.closest?.('a[download]');
      if (!link) return;
      const url = new URL(link.href);
      if (url.origin !== origin || !(url.protocol === 'blob:' ||
          (url.pathname === '/api/files' && url.searchParams.has('download')))) return;
      event.preventDefault();
      if (saving) send('busy');
      else void save(link, url);
    }, true);
  }
  window.addEventListener('message', connect);
}
