var App = {
	// key of the documents kept in the sessionStorage of the tab (survives F5)
	storageKey: 'wizdler.resources',

	bind: function(name) {
		var me = this;
		return function() {
			me[name].apply(me, arguments);
		};
	},

	// whether cookies and HTTP authentication are sent to other sites than the
	// one the WSDL comes from (off by default, set in the menu, per tab)
	sendCredentials: false,

	setStatus: function(text) {
		$('#status').text(text || '');
	},

	// Shows the tab (request or response).
	showTab: function(id) {
		$('.tab-content > .tab-pane').removeClass('active');
		$('#' + id).addClass('active');
		$('.nav-tabs > li').removeClass('active');
		$('.nav-tabs a[href="#' + id + '"]').parent().addClass('active');
	},

	showRequestBody: function() {
		this.showTab('request');
		this.requestEditor.resize();
	},

	showResponseBody: function() {
		this.showTab('response');
		this.responseEditor.resize();
	},

	// Opens or closes the menu next to the Go button.
	onMenuToggleClick: function(e) {
		e.preventDefault();
		e.stopPropagation();
		$(e.currentTarget).parent().toggleClass('open');
	},

	closeMenu: function() {
		$('.dropdown.open').removeClass('open');
	},

	onCredentialsClick: function(e) {
		e.preventDefault();
		this.sendCredentials = !this.sendCredentials;
		$('#credentials-check').toggleClass('invisible', !this.sendCredentials);
		this.updateAddressWarning();
	},

	// Marks the address when the request goes to another site than the one
	// the WSDL comes from.
	updateAddressWarning: function() {
		var address = String($('#address').val() || '').trim();
		var other = /^https?:\/\//i.test(address) && !Wsdl.sameOrigin(address, this.url);
		var title = '';
		if (other) {
			var host = '';
			try {
				host = new URL(address).host;
			} catch (e) {
			}
			title = 'The request goes to another site (' + host + ') than the WSDL comes from. ' +
				(this.sendCredentials ? 'Cookies are sent (turned on in the menu).' : 'Cookies are not sent.');
		}
		$('#address').toggleClass('warning', other).attr('title', title);
	},

	onShowRequestClick: function(e) {
		e.preventDefault();
		this.showRequestBody();
	},

	onShowResponseClick: function(e) {
		e.preventDefault();
		this.showResponseBody();
	},

	// Shows the error message in the request editor.
	showError: function(message) {
		this.setStatus('Error.');
		this.requestEditor.getSession().setValue('<!--' + Wsdl._commentText(message) + '-->');
		this.showRequestBody();
	},

	// Creates a unique address for the requested string.
	address: function(addresses, requested) {
		var original = requested;
		var index = 1;
		while (addresses.hasOwnProperty(requested))
			requested = original + ' (' + (++index) + ')';
		addresses[requested] = true;
		return '#/' + requested;
	},

	refreshCtxs: function(callback) {
		if (this.ctxs) {
			callback.call(this);
			return;
		}
		var me = this;
		Wsdl.parse(this.url, this.xml, true, function() {
			var addresses = new Object;
			var ctxs = new Object;
			var wsdl = this;
			$.each(wsdl.services, function() {
				var service = this;
				$.each(service.ports, function() {
					var port = this;
					var binding = wsdl.bindings[port.binding.full];
					var portType = binding && wsdl.portTypes[binding.type.full];
					if (portType) {
						$.each(binding.operations, function() {
							var operation = this;
							var portTypeOperation = portType.operations[this.name.full];
							var address = me.address(addresses, [service.name.local, port.name.local, operation.name.local].join('/'));
							ctxs[address] = {
								wsdl: wsdl,
								generator: wsdl.generator,
								service: service,
								binding: binding,
								port: port,
								portType: portType,
								portTypeOperation: portTypeOperation,
								operation: operation
							};
						});
					}
				});
			});
			me.ctxs = ctxs;
			callback.call(me);
		}, null, this.resources);
	},

	// Formats the response: XML is pretty printed, anything else is shown as is.
	formatResponse: function(text) {
		if (!text)
			return '';
		var xml = new DOMParser().parseFromString(text, 'text/xml');
		if (xml.getElementsByTagName('parsererror').length)
			return text;
		return vkbeautify.xml(text);
	},

	onGoClick: function(e) {
		e.preventDefault();
		if (this.busy || !this.request)
			return;

		var me = this;
		var url = String($('#address').val() || '').trim();
		var method = $('#method').val();
		if (!/^https?:\/\//i.test(url)) {
			alert('Only http:// and https:// addresses are supported.');
			return;
		}
		this.request.url = url;
		this.request.method = method;
		this.request.body = this.requestEditor.getSession().getValue();

		var hasBody = method != 'GET' && method != 'HEAD';
		var started = Date.now();
		this.busy = true;
		$('#go').prop('disabled', true);
		this.setStatus('Loading...');
		Wsdl.request({
			url: url,
			method: method,
			contentType: hasBody ? (this.request.contentType || 'text/xml; charset=utf-8') : null,
			headers: this.request.headers,
			body: hasBody ? this.request.body : null,
			// cookies go only to the site of the WSDL, unless allowed in the menu
			credentials: this.sendCredentials || Wsdl.sameOrigin(url, this.url) ? 'include' : 'omit'
		}, function(result) {
			me.busy = false;
			$('#go').prop('disabled', false);
			if (result.status) {
				me.setStatus(result.status + ' ' + result.statusText + ' (' + (Date.now() - started) + ' ms)');
				me.responseBody = me.formatResponse(result.text);
			} else {
				me.setStatus('Error: ' + result.statusText);
				me.responseBody = '<!--' + Wsdl._commentText('No response: ' + result.statusText) + '-->';
			}
			me.responseEditor.getSession().setValue(me.responseBody);
			me.showResponseBody();
		});
	},

	onExitClick: function(e) {
		e.preventDefault();
		close();
	},

	createEditor: function(id) {
		var editor = ace.edit(id);
		editor.setTheme('ace/theme/vs');
		editor.renderer.setShowGutter(false);
		editor.getSession().setUseWrapMode(true);
		editor.commands.addCommands([{
			name: "ungotoline",
			bindKey: {
				mac: "Command-L"
			},
			exec: function(editor, line) {
				return false;
			},
			readOnly: true
		}]);
		var session = editor.getSession();
		// the XML worker would only feed the gutter, which is hidden, and MV3
		// forbids the blob: worker Ace builds by default
		session.setUseWorker(false);
		session.setMode('ace/mode/xml');
		return editor;
	},

	open: function() {
		var ctx = this.ctxs[this.addr];
		if (!ctx) {
			this.showError('The operation was not found in the WSDL: ' + this.addr);
			return;
		}

		this.request = Wsdl.generateRequest(ctx);
		$('#method').val(this.request.method);
		$('#address').val(this.request.url);
		this.updateAddressWarning();
		this.requestEditor.getSession().setValue(this.request.body);
		this.setStatus('');
		this.showRequestBody();
	},

	parseArgs: function() {
		var hash = location.hash.substr(1);
		var args = hash.split('&');
		var result = new Object;
		for (var i = 0, n = args.length; i < n; ++i) {
			var pair = args[i];
			if (pair) {
				var index = pair.indexOf('=');
				try {
					var key = decodeURIComponent(index == -1 ? pair : pair.substr(0, index));
					var value = index == -1 ? '' : decodeURIComponent(pair.substr(index + 1));
					result[key] = value;
				} catch (e) {
					// ignore malformed argument
				}
			}
		}
		return result;
	},

	// Reads the documents (WSDL, XSD) the popup handed over (via the background
	// page). They are copied to the sessionStorage of this tab, so they are
	// available after reloading the page too.
	loadResources: function(args, callback) {
		var me = this;
		var fromTab = function() {
			try {
				var data = JSON.parse(sessionStorage.getItem(me.storageKey));
				if (data && data.url === args.wsdl && data.resources)
					return data.resources;
			} catch (e) {
			}
			return null;
		};

		var id = args.res;
		if (!id || !/^[0-9a-f-]{36}$/i.test(id) || !chrome.storage || !chrome.storage.session) {
			callback(fromTab());
			return;
		}
		var key = 'editor:' + id;
		chrome.storage.session.get(key, function(items) {
			var data = !chrome.runtime.lastError && items && items[key];
			if (!data) {
				callback(fromTab());
				return;
			}
			chrome.storage.session.remove(key);
			if (data.url !== args.wsdl || !data.resources) {
				callback(fromTab());
				return;
			}
			try {
				sessionStorage.setItem(me.storageKey, JSON.stringify({
					url: data.url,
					resources: data.resources
				}));
			} catch (e) {
				// too big; after reload the files are downloaded again
			}
			callback(data.resources);
		});
	},

	run: function() {
		var me = this;
		$('#go').on('click', this.bind('onGoClick'));
		$('a[href="#request"]').on('click', this.bind('onShowRequestClick'));
		$('a[href="#response"]').on('click', this.bind('onShowResponseClick'));
		$('a[href="#exit"]').on('click', this.bind('onExitClick'));
		$('a[href="#credentials"]').on('click', this.bind('onCredentialsClick'));
		$('.dropdown-toggle').on('click', this.bind('onMenuToggleClick'));
		$('#address').on('input', this.bind('updateAddressWarning'));
		// close the menu on any click outside of the toggle or on Escape
		$(document).on('click', this.bind('closeMenu'));
		$(document).on('keydown', function(e) {
			if (e.key === 'Escape')
				me.closeMenu();
		});

		this.requestEditor = this.createEditor('request');
		this.responseEditor = this.createEditor('response');

		var args = this.parseArgs();
		if (!args.wsdl)
			return;

		document.title = args.title || 'Wizdler';
		this.url = args.wsdl;
		this.addr = args.addr;
		this.setStatus('Loading...');

		var start = function(text) {
			me.xml = text;
			me.refreshCtxs(function() {
				me.open();
			});
		};

		this.loadResources(args, function(resources) {
			me.resources = resources;
			if (resources && typeof resources[args.wsdl] == 'string') {
				start(resources[args.wsdl]);
				return;
			}
			// not handed over (e.g. the editor URL was opened directly), so
			// download the WSDL
			if (!/^(?:https?|file):/i.test(args.wsdl)) {
				me.showError('Unsupported WSDL address: ' + args.wsdl);
				return;
			}
			// it is the site of the WSDL, so cookies may be sent
			Wsdl.request({ url: args.wsdl, credentials: 'include' }, function(result) {
				if (result.ok)
					start(result.text);
				else
					me.showError('Failed to load data from url: ' + args.wsdl);
			});
		});
	}
};

App.run();
