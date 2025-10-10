const ns = {
  wsdl: 'http://schemas.xmlsoap.org/wsdl/',
  xhtml: 'http://www.w3.org/1999/xhtml'
};

const xmlContent = getXmlContent();

if (xmlContent) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlContent, 'text/xml');
  const root = doc.documentElement;

  if (root.namespaceURI === ns.wsdl && root.localName === 'definitions') {
    chrome.runtime.sendMessage({ command: 'showPageAction' });
  }
}

function getXmlContent() {
  switch (document.documentElement.namespaceURI) {
    case ns.wsdl:
      return new XMLSerializer().serializeToString(document);
    case ns.xhtml:
      let el;
      if ((el = document.getElementById('webkit-xml-viewer-source-xml')))
        return el.innerHTML;
      //if ((el = document.querySelector('body>.xv-source-pane')))
      //  return el.textContent;
  }
  return null;
}

function downloadFile(name, data) {
  const a = document.createElementNS(ns.xhtml, 'a');
  a.download = name;
  a.href = data;
  const ev = document.createEvent('MouseEvents');
  ev.initEvent('click', true, true);
  a.dispatchEvent(ev);
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  switch (request.command) {
    case 'getXml':
      sendResponse(xmlContent);
      break;
    case 'download':
      downloadFile(request.name, request.data);
      sendResponse();
      break;
    default:
      sendResponse();
  }
});
