chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  const command = request && request.command;

  switch (command) {
    case 'showPageAction':
      if (sender.tab && sender.tab.id)
        chrome.action.enable(sender.tab.id);
      sendResponse();
      break;

  case 'openEditor':
    const editorUrl =
      chrome.runtime.getURL('editor.html') +
      '#wsdl=' + encodeURIComponent(request.url) +
      '&addr=' + encodeURIComponent(request.address) +
      '&title=' + encodeURIComponent(request.title);

    chrome.tabs.create({ url: editorUrl }, (newTab) => {
      // po krátké prodlevě pošli XML obsahu editoru
      if (request.xml) {
        setTimeout(() => {
          chrome.tabs.sendMessage(newTab.id, {
            command: 'injectWsdlXml',
            xml: request.xml,
            wsdlUrl: request.url
          });
        }, 800);
      }
    });
    break;



    case 'ajax':
      fetch(request.url, {
        method: request.type || 'GET',
        headers: request.headers || {},
        body: request.data || undefined
      })
        .then(async res => {
          if (res.ok) {
            const text = await res.text();
            sendResponse({ type: 'success', args: [text] });
          } else {
            sendResponse({ type: 'error' });
          }
        })
        .catch(() => sendResponse({ type: 'error' }));
      return true; // async response

    default:
      sendResponse();
  }
});

chrome.action.onClicked.addListener(async (tab) => {
  // získáme XML přímo ze stránky (content-script)
  chrome.tabs.sendMessage(tab.id, { command: 'getXml' }, (xmlContent) => {
    if (!xmlContent) {
      console.warn('No WSDL XML found on this page.');
      return;
    }

    // Otevře editor s WSDL daty
    const url =
      chrome.runtime.getURL('editor.html') +
      '#wsdl=' + encodeURIComponent(tab.url) +
      '&addr=' + encodeURIComponent(tab.url) +
      '&title=' + encodeURIComponent(tab.title);

    chrome.tabs.create({ url });
  });
});

