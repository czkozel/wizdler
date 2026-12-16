// The action icon behaves like the old page action: disabled everywhere until a
// content script reports it found a WSDL document in its tab.
chrome.runtime.onInstalled.addListener(function() {
	chrome.action.disable();
});

chrome.runtime.onStartup.addListener(function() {
	chrome.action.disable();
});

// Tab-specific enable state survives navigation, so reset it when the tab starts
// loading a new document.
chrome.tabs.onUpdated.addListener(function(tabId, changeInfo) {
	if (changeInfo.status === 'loading')
		chrome.action.disable(tabId).catch(function() { });
});

// The documents handed over to the editor are kept only for a short time.
var EDITOR_DATA_PREFIX = 'editor:';
var EDITOR_DATA_TTL = 10 * 60 * 1000;

// Checks whether the message comes from a page of this extension (popup,
// editor), not from a content script running inside of a web page.
function isExtensionPage(sender) {
	var base = chrome.runtime.getURL('');
	return sender.id === chrome.runtime.id &&
		typeof sender.url == 'string' &&
		sender.url.indexOf(base) === 0;
}

function isAllowedUrl(url) {
	return typeof url == 'string' && /^(?:https?|file):/i.test(url);
}

function asString(value, maxLength) {
	return typeof value == 'string' ? value.substr(0, maxLength) : '';
}

// Removes the handed over documents the editor did not pick up.
function purgeEditorData() {
	return chrome.storage.session.get(null).then(function(items) {
		var now = Date.now();
		var stale = Object.keys(items).filter(function(key) {
			return key.indexOf(EDITOR_DATA_PREFIX) === 0 &&
				!(items[key] && now - items[key].created < EDITOR_DATA_TTL);
		});
		if (stale.length)
			return chrome.storage.session.remove(stale);
	});
}

// Stores the WSDL and XSD files already downloaded by the popup, so the editor
// does not need to download them again (that would not work for local files
// or pages behind a login). Resolves with the key or null.
function storeEditorData(url, resources) {
	if (!resources || typeof resources != 'object')
		return Promise.resolve(null);
	var clean = {};
	var count = 0;
	Object.keys(resources).forEach(function(key) {
		if (isAllowedUrl(key) && typeof resources[key] == 'string') {
			clean[key] = resources[key];
			++count;
		}
	});
	if (!count)
		return Promise.resolve(null);

	var key = EDITOR_DATA_PREFIX + crypto.randomUUID();
	var items = {};
	items[key] = {
		created: Date.now(),
		url: url,
		resources: clean
	};
	return purgeEditorData().catch(function() { }).then(function() {
		return chrome.storage.session.set(items);
	}).then(function() {
		return key.substr(EDITOR_DATA_PREFIX.length);
	}, function(e) {
		// e.g. quota exceeded; the editor downloads the files itself then
		console.warn('Wizdler: documents could not be handed over to the editor:', e);
		return null;
	});
}

function openEditor(request) {
	var url = request.url;
	if (!isAllowedUrl(url))
		return Promise.resolve();
	return storeEditorData(url, request.resources).then(function(id) {
		var editorUrl = chrome.runtime.getURL('editor.html') +
			'#wsdl=' + encodeURIComponent(url) +
			'&addr=' + encodeURIComponent(asString(request.address, 2048)) +
			'&title=' + encodeURIComponent(asString(request.title, 256));
		if (id)
			editorUrl += '&res=' + encodeURIComponent(id);
		return chrome.tabs.create({ url: editorUrl });
	});
}

chrome.runtime.onMessage.addListener(
	function(request, sender, sendResponse) {
		var command = request && request.command;
		switch (command) {
			// sent by the content script when the page contains WSDL
			case 'showPageAction':
				if (sender.tab && sender.tab.id >= 0)
					chrome.action.enable(sender.tab.id).catch(function() { });
				sendResponse();
				break;

			// sent by the popup
			case 'openEditor':
				if (!isExtensionPage(sender)) {
					sendResponse();
					break;
				}
				openEditor(request).catch(function(e) {
					console.error('Wizdler: editor could not be opened:', e);
				}).then(function() {
					sendResponse();
				});
				return true;

			default:
				sendResponse();
		}
	}
);
