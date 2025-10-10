var App = {
	url: null,

	initializeCanvasImages: function() {
	  // původní šipky Canvas API – Chrome už nepodporuje
	  return;
	},

	initializeScroller: function() {
		$('body').addClass('scroller');
		$('#tree').wrap(
			$('<div class="antiscroll-wrap">')
				.append($('<div class="antiscroll-inner">'))
		);
		setTimeout(function() {
			var scroller = $('.antiscroll-wrap').antiscroll().data('antiscroll');
			var resize = function() {
				scroller.inner
					.width($(window).width())
					.height($(window).height());
				scroller.refresh();
			};
			$(window).resize(resize);
			resize();
		}, 500);
	},

	downloadFile: function(name, data) {
		if (chrome.tabs) {
			chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
				if (tabs[0])
					chrome.tabs.sendMessage(tabs[0].id, {
						command: 'download',
						name: name,
						data: data
					});
			});
		} else {
			var a = document.createElement('a');
			a.download = name;
			a.href = data;
			a.click();
		}
	},

	getWSDL: function(callback) {
		if (chrome.tabs) {
			chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
				if (!tabs[0]) return;
				chrome.tabs.sendMessage(tabs[0].id, { command: 'getXml' }, function(data) {
					callback(null, data);
				});
			});
		} else {
			$.ajax({
				url: App.url,
				dataType: 'text',
				success: function(data) { callback(null, data); },
				error: function() { callback(new Error('Failed to load data from url: ' + App.url)); }
			});
		}
	},

	getUrl: function(callback) {
		if (chrome.tabs) {
			chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
				callback(tabs[0] ? tabs[0].url : '');
			});
		} else callback(App.url);
	},

	getFilenameFromURL: function(url, ext) {
		var name = url.substring(url.lastIndexOf('/') + 1).replace(/[^a-z0-9\-\.]/gi, '_');
		if (ext && !name.endsWith(ext)) name += ext;
		return name;
	},

	address: function(addresses, requested) {
		var original = requested, index = 1;
		while (addresses.hasOwnProperty(requested))
			requested = original + ' (' + (++index) + ')';
		addresses[requested] = true;
		return '#/' + requested;
	},

	sort: function(arr) {
		arr.sort(function(a, b) {
			return a.name.local.localeCompare(b.name.local);
		});
		return arr;
	},

	createTree: function(wsdl) {
		var addresses = {};
		var $servicesUl = $('<ul class="collapsible">');
		$.each(App.sort(wsdl.services), function() {
			var service = this;
			var $serviceLi = $('<li>')
				.append(
					$('<span>').append(
						$('<a id="wsdl">')
							.attr('href', App.address(addresses, 'download'))
							.text(this.name.local)
							.data('ctx', { wsdl: wsdl, service: service })
					)
				)
				.appendTo($servicesUl);
			var $portsUl = $('<ul class="collapsible">').appendTo($serviceLi);
			$.each(App.sort(this.ports), function() {
				var port = this;
				var $portLi = $('<li>')
					.append($('<span>').text(this.name.local))
					.prop('title', this.description)
					.appendTo($portsUl);
				var binding = wsdl.bindings[this.binding.full];
				if (binding) {
					var portType = wsdl.portTypes[binding.type.full];
					var $operationsUl = $('<ul class="operations">').appendTo($portLi);
					$.each(App.sort(binding.operations), function() {
						var operation = this;
						var portTypeOperation = portType.operations[this.name.full];
						var address = App.address(addresses, [service.name.local, port.name.local, operation.name.local].join('/'));
						var $operationLi = $('<li>')
							.append(
								$('<a>')
									.prop('href', address)
									.text(this.name.local)
									.data('ctx', {
										wsdl: wsdl,
										address: address,
										service: service,
										port: port,
										binding: binding,
										portType: portType,
										portTypeOperation: portTypeOperation,
										operation: operation
									})
							)
							.prop('title', this.description || portTypeOperation.description)
							.appendTo($operationsUl);
					});
				}
			});
		});
		$servicesUl.find('ul.collapsible>li>ul').parents().addClass('expanded');
		$servicesUl.appendTo($('#tree'));

		if (chrome.tabs) App.initializeScroller();
	},

	openEditor: function(opts) {
	  // načteme XML z aktuálního tabu a pošleme spolu s požadavkem
	  chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
	    if (!tabs[0]) return;
	    chrome.tabs.sendMessage(tabs[0].id, { command: 'getXml' }, (xmlContent) => {
	      chrome.runtime.sendMessage({
	        command: 'openEditor',
	        url: opts.url,
	        address: opts.address,
	        title: opts.title,
	        xml: xmlContent
	      });
	    });
	  });
	},


	onReceiveWSDL: function(err, data) {
		if (err) {
			alert(err.message);
			return;
		}
		App.getUrl(function(url) {
			Wsdl.parse(url, data, false, App.createTree);
		});
	},

	onListItemClick: function() {
		var $this = $(this).parent();
		if ($this.hasClass('collapsed'))
			$this.removeClass('collapsed').addClass('expanded');
		else if ($this.hasClass('expanded'))
			$this.removeClass('expanded').addClass('collapsed');
		return false;
	},

	onServiceClick: function(e) {
		e.preventDefault();
		var ctx = $(this).data('ctx');
		var wsdl = ctx.wsdl;
		App.getUrl(function(url) {
			wsdl._parseSchema(url, function() {
				var zipName = App.getFilenameFromURL(url, '.zip');
				if (wsdl.zip) {
					App.downloadFile(zipName, wsdl.zip);
					return;
				}
				var names = {};
				var zip = new JSZip();
				zip.file(App.getFilenameFromURL(url, '.wsdl'), wsdl.text || '');
				for (var i = 0, imports = wsdl.imports, n = imports.length; i < n; ++i)
					zip.file(App.getFilenameFromURL(imports[i].location, '.xsd'), imports[i].text || '');
				wsdl.zip = 'data:application/zip;base64,' + zip.generate();
				App.downloadFile(zipName, wsdl.zip);
			});
		});
	},

	onOperationClick: function(e) {
		e.preventDefault();
		var ctx = $(this).data('ctx');
		App.getUrl(function(url) {
			ctx.wsdl._parseSchema(url, function() {
				App.openEditor({
					title: ctx.operation.name.local,
					address: ctx.address,
					url: ctx.wsdl.url
				});
			});
		});
	},

	run: function() {
		this.initializeCanvasImages();
		$(document).on('click', 'ul.collapsible li>span:first-child', this.onListItemClick);
		$(document).on('click', 'a[id=wsdl]', this.onServiceClick);
		$(document).on('click', 'ul.operations>li>a', this.onOperationClick);

		App.getWSDL(App.onReceiveWSDL);
	}
};

App.run();
