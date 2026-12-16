// WSDL document
// resources: optional map url -> text of already downloaded files (WSDL, XSD)
// used as a cache, so they are not downloaded again.
function Wsdl(url, text, resources) {
	this.url = url;
	this.text = text;
	this.messages = new Object;
	this.portTypes = new Object;
	this.bindings = new Object;
	this.services = new Array;
	this.imports = new Array;

	this.resources = new Object;
	if (resources)
		for (var x in resources)
			if (Object.prototype.hasOwnProperty.call(resources, x) && typeof resources[x] == 'string')
				this.resources[x] = resources[x];
	this.resources[url] = text;
}

// Important namespaces.
Wsdl.ns = {
	soap: 'http://schemas.xmlsoap.org/wsdl/soap/',
	soap12: 'http://schemas.xmlsoap.org/wsdl/soap12/',
	soapEnv: 'http://schemas.xmlsoap.org/soap/envelope/',
	soap12Env: 'http://www.w3.org/2003/05/soap-envelope',
	http: 'http://schemas.xmlsoap.org/wsdl/http/',
	wsdl: 'http://schemas.xmlsoap.org/wsdl/',
	schema: 'http://www.w3.org/2001/XMLSchema'
};

// Resolves the location of an imported resource against the URL of the
// document that references it. Returns null if the location cannot be used:
// only http(s) and file URLs are allowed, and a file URL only when the
// referencing document is a local file itself, so a WSDL from the web cannot
// make the extension read local files.
Wsdl._resolveURL = function(baseURL, location) {
	var url;
	try {
		url = new URL(location, baseURL);
	} catch (e) {
		return null;
	}
	var base = null;
	try {
		base = new URL(baseURL);
	} catch (e) {
	}
	switch (url.protocol) {
		case 'http:':
		case 'https:':
			break;
		case 'file:':
			if (!base || base.protocol != 'file:')
				return null;
			break;
		default:
			return null;
	}
	url.hash = '';
	return url.href;
};

// Checks whether both URLs are http(s) URLs of the same origin.
Wsdl.sameOrigin = function(url1, url2) {
	try {
		var a = new URL(url1);
		var b = new URL(url2);
		return /^https?:$/.test(a.protocol) && a.origin === b.origin;
	} catch (e) {
		return false;
	}
};

// Sends an HTTP request.
//   opts: { url, method, headers, contentType, body, credentials }
//     credentials: 'include' sends cookies and HTTP authentication, otherwise
//     they are never sent (default)
//   callback(result): result = { ok, status, statusText, text, contentType }
// http(s) requests never send the Referer header (it would reveal the ID of
// the extension) and are not cached.
Wsdl.request = function(opts, callback) {
	var done = false;
	var finish = function(result) {
		if (done)
			return;
		done = true;
		callback(result);
	};
	var fail = function(message) {
		finish({ ok: false, status: 0, statusText: message, text: '', contentType: null });
	};

	if (/^file:/i.test(opts.url)) {
		Wsdl._requestFile(opts, finish, fail);
		return;
	}
	if (!/^https?:/i.test(opts.url)) {
		fail('Unsupported address');
		return;
	}

	var headers = new Object;
	if (opts.headers)
		for (var x in opts.headers)
			if (Object.prototype.hasOwnProperty.call(opts.headers, x))
				headers[x] = opts.headers[x];
	if (opts.contentType)
		headers['Content-Type'] = opts.contentType;

	var response;
	try {
		fetch(opts.url, {
			method: opts.method || 'GET',
			headers: headers,
			body: opts.body == null ? undefined : opts.body,
			credentials: opts.credentials === 'include' ? 'include' : 'omit',
			referrerPolicy: 'no-referrer',
			cache: 'no-store',
			redirect: 'follow'
		}).then(function(res) {
			response = res;
			return res.text();
		}).then(function(text) {
			finish({
				ok: response.ok,
				status: response.status,
				statusText: response.statusText,
				text: text,
				contentType: response.headers.get('Content-Type')
			});
		}, function(e) {
			fail((e && e.message) || 'Network error');
		});
	} catch (e) {
		fail(e.message);
	}
};

// Reads a local file (file:// URL) using XMLHttpRequest; fetch() does not
// support file URLs. Works only when the access to file URLs is allowed for
// the extension; XHR reports status 0 on success.
Wsdl._requestFile = function(opts, finish, fail) {
	var xhr = new XMLHttpRequest;
	try {
		xhr.open('GET', opts.url, true);
	} catch (e) {
		fail(e.message);
		return;
	}
	xhr.onload = function() {
		var text = xhr.responseText || '';
		finish({
			ok: (xhr.status >= 200 && xhr.status < 300) || (xhr.status === 0 && text !== ''),
			status: xhr.status,
			statusText: xhr.statusText,
			text: text,
			contentType: null
		});
	};
	xhr.onerror = function() {
		fail('The file could not be read (is the access to file URLs allowed?)');
	};
	try {
		xhr.send(null);
	} catch (e) {
		fail(e.message);
	}
};

// Parses WSDL.
// loadSchema: when false, the XSD imports are not downloaded now; they are
// downloaded on demand by calling _parseSchema.
// resources: optional cache of already downloaded files (see Wsdl constructor).
Wsdl.parse = function(url, text, loadSchema, callback, scope, resources) {
	var wsdl = new Wsdl(url, text, resources);
	wsdl._parseWSDL(url, function() {
		if (loadSchema)
			wsdl._parseSchema(url, callback, scope, [wsdl]);
		else
			wsdl._apply(callback, scope, [wsdl]);
	}, scope);
	return wsdl;
};

// Formatters.	
Wsdl.format = {
	// Formats the document as XML message.
	xml: function(doc) {
		var text = doc ? new XMLSerializer().serializeToString(doc) : '';
		// fix unqualified namespaces
		text = text.replace(/ xmlns="\0"/g, ' xmlns=""');
		return vkbeautify.xml(text);
	}
};

// Makes the text safe to be used inside of an XML comment ("--" is not allowed).
Wsdl._commentText = function(text) {
	return ' ' + String(text).replace(/-(?=-)/g, '- ') + ' ';
};

// Creates an XML comment.
Wsdl._comment = function(doc, text) {
	return doc.createComment(Wsdl._commentText(text));
};

// Generates the sample XML for a message part. A part refers either to a global
// element (document style) or to a type (RPC style; some document style WSDLs
// use it too). A part with a type is written as an unqualified element named
// after the part.
Wsdl._writePart = function(generator, part) {
	if (part.element)
		return generator.writeXml(part.element).documentElement;
	return generator.writeTypeXml(null, part.name, part.type).documentElement;
};

// Appends the sample XML of the part to the parent; if it cannot be generated,
// appends a comment with the reason, so the rest of the message is still usable.
Wsdl._appendPart = function(parentEl, generator, part) {
	var doc = parentEl.ownerDocument;
	try {
		parentEl.appendChild(doc.importNode(Wsdl._writePart(generator, part), true));
	} catch (e) {
		parentEl.appendChild(Wsdl._comment(doc, 'Part "' + part.name + '" could not be generated: ' + e.message));
	}
};

// Gets the parts of the message listed in the space separated "parts"
// attribute; all parts if the attribute is missing.
Wsdl._selectParts = function(message, parts) {
	if (!parts)
		return message.parts;
	var names = parts.split(/\s+/);
	return $.grep(message.parts, function(part) {
		return names.indexOf(part.name) != -1;
	});
};

Wsdl._generateSoapMessage = function(ctx, soapVersion) {
	var ns = Wsdl.ns[soapVersion + 'Env'];
	var generator = ctx.wsdl.generator;
	if (!generator)
		throw new Error('The XML schema of the WSDL was not loaded.');
	var input = ctx.operation.input[soapVersion];
	if (!input)
		throw new Error('The operation has no SOAP input.');
	var doc = document.implementation.createDocument(ns, 'Envelope', null);

	// SOAP headers
	var headers = input.headers;
	if (headers.length) {
		var hdr = doc.createElementNS(ns, 'Header');
		doc.documentElement.appendChild(hdr);
		$.each(headers, function() {
			var message = ctx.wsdl.messages[this.message.full];
			if (!message) {
				hdr.appendChild(Wsdl._comment(doc, 'Header message was not found: ' + this.message.full));
				return;
			}
			var parts = Wsdl._selectParts(message, this.parts);
			if (parts.length)
				Wsdl._appendPart(hdr, generator, parts[0]);
		});
	}

	// SOAP body
	var bodyEl = doc.createElementNS(ns, 'Body');
	doc.documentElement.appendChild(bodyEl);
	var message = ctx.portTypeOperation && ctx.wsdl.messages[ctx.portTypeOperation.input.full];
	if (!message) {
		bodyEl.appendChild(Wsdl._comment(doc, 'Input message of the operation was not found.'));
		return doc;
	}
	var body = input.body || {};
	var parts = Wsdl._selectParts(message, body.parts);
	if (ctx.operation[soapVersion].style == 'rpc') {
		// the wrapper element is in the namespace from soap:body (WS-I BP R2717),
		// the part accessors are unqualified (WS-I BP R2735)
		var wrapper = doc.createElementNS(body.namespace || ctx.operation.name.ns, ctx.operation.name.local);
		bodyEl.appendChild(wrapper);
		$.each(parts, function() {
			Wsdl._appendPart(wrapper, generator, this);
		});
	} else {
		$.each(parts, function() {
			Wsdl._appendPart(bodyEl, generator, this);
		});
	}

	return doc;
};

Wsdl.generateRequest = function(ctx) {
	var request = {
		method: 'POST',
		url: '',
		headers: new Object,
		contentType: null,
		body: ''
	};
	var operation = ctx.operation;
	if (!operation || !operation.input)
		return request;

	var version = operation.soap12 ? 'soap12' : operation.soap ? 'soap' : null;
	if (version) {
		var port = ctx.port[version];
		request.url = (port && port.address) || '';
		// the action must not break the quoted header value
		var action = (operation[version].action || '').replace(/["\r\n]/g, '');
		if (version == 'soap12') {
			// SOAP 1.2 carries the action in the Content-Type header (RFC 3902)
			request.contentType = 'application/soap+xml; charset=utf-8' + (action ? '; action="' + action + '"' : '');
		} else {
			// SOAP 1.1 requires the SOAPAction header, its value is quoted
			request.contentType = 'text/xml; charset=utf-8';
			request.headers['SOAPAction'] = '"' + action + '"';
		}
		try {
			request.body = Wsdl.format.xml(Wsdl._generateSoapMessage(ctx, version));
		} catch (e) {
			request.body = '<!--' + Wsdl._commentText(e.message) + '-->';
		}
	} else if (operation.http) {
		request.method = (ctx.binding.http && ctx.binding.http.verb) || 'GET';
		request.url = ((ctx.port.http && ctx.port.http.address) || '') + (operation.http.location || '');
	}
	return request;
};

// Gets the value of the attribute with specified namespace.
Wsdl._attr = function(element, name, ns) {
	if (!element)
		return '';
	return element.getAttributeNS(ns || null, name);
};

// Gets child elements by tag name with specified namespace.
Wsdl._children = function(element, ns, tagName) {
	// RPC-style WSDLs carry their types on the message parts and may have no
	// <types> element at all, so the parent is not guaranteed to exist
	if (!element)
		return [];
	var children = element.childNodes;
	var result = [];
	for (var i = 0, n = children.length; i < n; ++i) {
		var child = children[i];
		if (child.nodeType == 1 && child.namespaceURI == ns && child.localName == tagName)
			result.push(child);
	}
	return result;
};

// Gets the first child element by tag name with specified namespace.
Wsdl._child = function(element, ns, name) {
	return $(Wsdl._children(element, ns, name)).get(0);
};

// Resolves namespace of an XML node. A name without prefix gets the target
// namespace of the document (used for WSDL names and references).
Wsdl._resolveNS = function(node, name) {
	name = name || '';
	var index = name.indexOf(':');
	var ns, local;
	if (index == -1) {
		ns = node.ownerDocument.documentElement.getAttributeNS(null, 'targetNamespace');
		local = name;
	} else {
		ns = node.lookupNamespaceURI(name.substr(0, index));
		local = name.substr(index + 1);
	}
	return {
		ns: ns,
		local: local,
		full: ns + ':' + local
	};
};

// Resolves a QName used in an XML schema (type, base, ref, ...). A name without
// prefix is in the default namespace; when there is none (or it is the WSDL
// namespace inherited from the WSDL root, which is a common mistake), the target
// namespace of the enclosing schema is used.
Wsdl._resolveSchemaQName = function(node, name) {
	name = name || '';
	var index = name.indexOf(':');
	var ns, local;
	if (index == -1) {
		ns = node.lookupNamespaceURI(null);
		if (!ns || ns == Wsdl.ns.wsdl) {
			ns = null;
			for (var e = node; e && e.nodeType == 1; e = e.parentNode)
				if (e.localName == 'schema' && e.namespaceURI == Wsdl.ns.schema) {
					ns = e.getAttributeNS(null, 'targetNamespace');
					break;
				}
		}
		local = name;
	} else {
		ns = node.lookupNamespaceURI(name.substr(0, index));
		local = name.substr(index + 1);
	}
	return {
		ns: ns,
		local: local,
		full: ns + ':' + local
	};
};

// Prototype.
Wsdl.prototype = {
	// The URL of the WSDL.
	url: null,
	
	// The XML that represents the WSDL as text.
	text: null,
	
	// The XML that represents the WSDL as XML document.
	_XML: null,

	// Messages of the web service.
	messages: null,
	
	// Port types of the web service.
	portTypes: null,
	
	// Bindings of the web service.
	bindings: null,
	
	// Services of the web service.
	services: null,
	
	// Imports of the web service.
	imports: null,

	// All web resources downloaded.
	resources: null,
	
	// Indicates whether the XML text was parsed.
	_parsed: false,

	// Indicates whether all related XSD schemas were loaded and parsed.
	_loaded: false,
	
	// The XML sample generator.
	generator: null,
	
	// Helper for downloading WSDL-related resources; already downloaded
	// resources are taken from the cache. Cookies are sent only to the site
	// the WSDL comes from.
	_ajax: function(url, callback) {
		var resources = this.resources;
		if (Object.prototype.hasOwnProperty.call(resources, url)) {
			callback(null, resources[url]);
			return;
		}
		Wsdl.request({
			url: url,
			credentials: Wsdl.sameOrigin(url, this.url) ? 'include' : 'omit'
		}, function(result) {
			if (!result.ok) {
				callback(new Error('Failed to load data from url: ' + url));
				return;
			}
			resources[url] = result.text;
			callback(null, result.text);
		});
	},
	
	// Calls the function.
	_apply: function(callback, scope, args) {
		if (!callback)
			return;
		callback.apply(scope || this, args);
	},
	
	// Gets the WSDL as XML document.
	_getXML: function() {
		if (!this._XML) {
			var parser = new DOMParser;
			this._XML = parser.parseFromString(this.text, 'text/xml');
		}
		return this._XML;
	},
	
	// Gets the XSD schema.
	_getSchemas: function() {
		// shortcuts
		var ns = Wsdl.ns;
		var attr = Wsdl._attr;
		var children = Wsdl._children;
		var child = Wsdl._child;

		// get the schema
		var xml = this._getXML();
		var types = child(xml.documentElement, ns.wsdl, 'types');
		var schemas = children(types, ns.schema, 'schema');
		return schemas;
	},
	
	// Gets the xsd:import elements of all schemas in the WSDL.
	_getImports: function() {
		var result = new Array;
		$.each(this._getSchemas(), function() {
			Array.prototype.push.apply(result, Wsdl._children(this, Wsdl.ns.schema, 'import'));
		});
		return result;
	},

	// Resolves import. Overrride this to cache imports or to modify URL.
	// Calls callback(err, imported); imported is null when it failed.
	_resolveImport: function(url, ns, callback) {
		var resources = this.resources;
		this._ajax(url, function(err, data) {
			if (err) {
				callback(err, null);
				return;
			}
			var xml = new DOMParser().parseFromString(data, 'text/xml');
			var root = xml.documentElement;
			if (!root || root.namespaceURI != Wsdl.ns.schema || root.localName != 'schema') {
				// keep only valid schemas (the resources are handed over to the editor)
				delete resources[url];
				callback(new Error('Not an XML schema: ' + url), null);
				return;
			}
			callback(null, {
				location: url,
				ns: ns,
				text: data,
				XML: xml
			});
		});
	},

	// Resolves all imports in the schema.
	_resolveImports: function(baseURL, imports, callback) {
		var result = new Array;

		// collect the URLs to download (each only once)
		var toLoad = new Array;
		var seen = new Object;
		for (var i = 0, n = imports.length; i < n; ++i) {
			var loc = imports[i].getAttributeNS(null, 'schemaLocation');
			if (!loc)
				continue;
			var url = Wsdl._resolveURL(baseURL, loc);
			if (!url) {
				console.warn('Wizdler: import was skipped (not allowed location):', loc);
				continue;
			}
			if (seen.hasOwnProperty(url))
				continue;
			seen[url] = true;
			toLoad.push({
				url: url,
				ns: imports[i].getAttributeNS(null, 'namespace')
			});
		}

		// there are no imports to resolve
		if (!toLoad.length) {
			callback(result);
			return;
		}

		var count = 0;
		var done = function(err, imported) {
			if (err)
				console.warn('Wizdler:', err.message);
			if (imported)
				result.push(imported);
			if (++count == toLoad.length)
				callback(result);
		};
		for (var i = 0, n = toLoad.length; i < n; ++i)
			this._resolveImport(toLoad[i].url, toLoad[i].ns, done);
	},

	// Parses the schema from the WSDL. Downloads the imported XSD files first.
	_parseSchema: function(url, callback, scope, args) {
		scope = scope || this;

		// if already loaded, just call the callback
		if (this._loaded) {
			this._apply(callback, scope, args);
			return;
		}

		// if it is being loaded, call the callback when it is done
		if (this._pending) {
			this._pending.push([callback, scope, args]);
			return;
		}
		this._pending = [[callback, scope, args]];

		// resolve imports
		var me = this;
		var schemas = this._getSchemas();
		var imports = this._getImports();

		this._resolveImports(url, imports, function(imports) {
			Array.prototype.push.apply(me.imports, imports);
			try {
				me.generator = new XmlSampleGenerator(me.targetNamespace, schemas, imports);
			} catch (e) {
				console.error('Wizdler: XML schema could not be processed:', e);
				me.generator = null;
			}
			me._loaded = true;
			var pending = me._pending;
			me._pending = null;
			for (var i = 0, n = pending.length; i < n; ++i)
				me._apply(pending[i][0], pending[i][1], pending[i][2]);
		});
	},

	// Parses the SOAP input or output element.	
	_parseSoapInputOrOutput: function(io, soapNs) {
		// shortcuts
		var ns = Wsdl.ns;
		var attr = Wsdl._attr;
		var children = Wsdl._children;
		var child = Wsdl._child;

		var result = {
			body: null,
			headers: new Array
		};
		var body = child(io, soapNs, 'body');
		if (body)
			result.body = {
				parts: attr(body, 'parts'),
				use: attr(body, 'use'),
				encodingStyle: attr(body, 'encodingStyle'),
				namespace: attr(body, 'namespace')
			};
		$.each(children(io, soapNs, 'header'), function() {
			var header = {
				message: Wsdl._resolveNS(this, attr(this, 'message')),
				parts: attr(this, 'part'),
				use: attr(this, 'use'),
				encodingStyle: attr(this, 'encodingStyle'),
				namespace: attr(this, 'namespace'),
				faults: new Array
			};
			$.each(children(this, soapNs, 'headerfault'), function() {
				var fault = {
					message: attr(this, 'message'),
					parts: attr(this, 'part'),
					use: attr(this, 'use'),
					encodingStyle: attr(this, 'encodingStyle'),
					namespace: attr(this, 'namespace')
				};
				header.faults.push(fault);
			});
			result.headers.push(header);
		});
		return result;
	},

	// Parses the HTTP input or output element.	
	_parseHttpInputOrOutput: function(io) {
		// shortcuts
		var ns = Wsdl.ns;
		var child = Wsdl._child;

		var result = {
			urlEncoded: !!child(io, ns.http, 'urlEncoded'),
			urlReplacement: !!child(io, ns.http, 'urlReplacement')
		};
		return result;
	},

	// Parses the WSDL.	
	_parseWSDL: function(url, callback, scope) {
		scope = scope || this;
		
		// if already parsed, just call the callback
		if (this._parsed) {
			this._apply(callback, scope);
			return;
		}

		// mark as parsed
		this._parsed = true;
		
		// shortcuts
		var me = this;
		var ns = Wsdl.ns;
		var attr = Wsdl._attr;
		var children = Wsdl._children;
		var child = Wsdl._child;
		var parser = new DOMParser;
		var xml = parser.parseFromString(this.text, 'text/xml');

		this.targetNamespace = xml.documentElement.getAttributeNS(null, 'targetNamespace');

		// message
		$.each(children(xml.documentElement, ns.wsdl, 'message'), function() {
			var message = {
				name: Wsdl._resolveNS(this, attr(this, 'name')),
				parts: new Array
			};
			// message/part
			$.each(children(this, ns.wsdl, 'part'), function() {
				var element = attr(this, 'element');
				var type = attr(this, 'type');
				var part = {
					name: attr(this, 'name'),
					element: element ? Wsdl._resolveNS(this, element) : null,
					type: type ? Wsdl._resolveNS(this, type) : null
				};
				message.parts.push(part);
			});
			me.messages[message.name.full] = message;
		});
		// portType
		$.each(children(xml.documentElement, ns.wsdl, 'portType'), function() {
			var portType = {
				name: Wsdl._resolveNS(this, attr(this, 'name')),
				operations: new Object
			};
			// portType/operation
			$.each(children(this, ns.wsdl, 'operation'), function() {
				var operation = {
					name: Wsdl._resolveNS(this, attr(this, 'name')),
					description: $(children(this, ns.wsdl, 'documentation')).text(),
					input: Wsdl._resolveNS(this, attr(child(this, ns.wsdl, 'input'), 'message')),
					output: Wsdl._resolveNS(this, attr(child(this, ns.wsdl, 'output'), 'message'))
				};
				portType.operations[operation.name.full] = operation;
			});
			me.portTypes[portType.name.full] = portType;
		});
		// binding
		$.each(children(xml.documentElement, ns.wsdl, 'binding'), function() {
			var binding = {
				name: Wsdl._resolveNS(this, attr(this, 'name')),
				type: Wsdl._resolveNS(this, attr(this, 'type')),
				description: $(children(this, ns.wsdl, 'documentation')).text(),
				operations: new Array
			};
			var soapBinding = child(this, ns.soap, 'binding');
			if (soapBinding)
				binding.soap = {
					transport: attr(soapBinding, 'transport'),
					style: attr(soapBinding, 'style') || 'document'
				};
			var soap12Binding = child(this, ns.soap12, 'binding');
			if (soap12Binding)
				binding.soap12 = {
					style: attr(soap12Binding, 'style') || 'document'
				};
			var httpBinding = child(this, ns.http, 'binding');
			if (httpBinding)
				binding.http = {
					verb: attr(httpBinding, 'verb')
				};
			
			// binding/operation
			$.each(children(this, ns.wsdl, 'operation'), function() {
				var operation = {
					name: Wsdl._resolveNS(this, attr(this, 'name')),
					description: $(children(this, ns.wsdl, 'documentation')).text()
				};
				if (binding.soap) {
					var soapOperation = child(this, ns.soap, 'operation');
					operation.soap = {
						action: attr(soapOperation, 'soapAction'),
						style: attr(soapOperation, 'style') || binding.soap.style
					};
				}
				if (binding.soap12) {
					var soap12Operation = child(this, ns.soap12, 'operation');
					operation.soap12 = {
						action: attr(soap12Operation, 'soapAction'),
						style: attr(soap12Operation, 'style') || binding.soap12.style
					};
				}
				if (binding.http) {
					var httpOperation = child(this, ns.http, 'operation');
					operation.http = {
						location: attr(httpOperation, 'location')
					};
				}
				// binding/operation/input
				var input = child(this, ns.wsdl, 'input');
				if (input) {
					operation.input = new Object;
					if (binding.soap)
						operation.input.soap = me._parseSoapInputOrOutput(input, ns.soap);
					if (binding.soap12)
						operation.input.soap12 = me._parseSoapInputOrOutput(input, ns.soap12);
					if (binding.http)
						operation.input.http = me._parseHttpInputOrOutput(input);
				}
				// binding/operation/output
				var output = child(this, ns.wsdl, 'output');
				if (output) {
					operation.output = new Object;
					if (binding.soap)
						operation.output.soap = me._parseSoapInputOrOutput(output, ns.soap);
					if (binding.soap12)
						operation.output.soap12 = me._parseSoapInputOrOutput(output, ns.soap12);
					if (binding.http)
						operation.output.http = me._parseHttpInputOrOutput(output);
				}
				binding.operations.push(operation);
			});
			me.bindings[binding.name.full] = binding;
		});
		// service
		$.each(children(xml.documentElement, ns.wsdl, 'service'), function() {
			var service = {
				name: Wsdl._resolveNS(this, attr(this, 'name')),
				description: $(children(this, ns.wsdl, 'documentation')).text(),
				ports: new Array
			};
			// service/port
			$.each(children(this, ns.wsdl, 'port'), function() {
				var port = {
					name: Wsdl._resolveNS(this, attr(this, 'name')),
					description: $(children(this, ns.wsdl, 'documentation')).text(),
					binding: Wsdl._resolveNS(this, attr(this, 'binding')),
					address: null
				};
				var binding = me.bindings[port.binding.full];
				if (binding) {
					if (binding.soap)
						port.soap = {
							address: attr(child(this, ns.soap, 'address'), 'location')
						};
					if (binding.soap12)
						port.soap12 = {
							address: attr(child(this, ns.soap12, 'address'), 'location')
						};
					if (binding.http)
						port.http = {
							address: attr(child(this, ns.http, 'address'), 'location')
						};
				}
				service.ports.push(port);
			});
			me.services.push(service);
		});

		this._apply(callback, scope);
	}
};
