// Minimal ZIP writer (files are stored without compression), used to download
// the WSDL with its XSD files.
//   var zip = new Zip();
//   zip.file('service.wsdl', text);
//   var url = zip.toDataURL();   // data:application/zip;base64,...
function Zip() {
	this.files = new Array;
}

Zip._crcTable = null;

Zip._crc32 = function(bytes) {
	var table = Zip._crcTable;
	if (!table) {
		table = Zip._crcTable = new Uint32Array(256);
		for (var n = 0; n < 256; ++n) {
			var c = n;
			for (var k = 0; k < 8; ++k)
				c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
			table[n] = c >>> 0;
		}
	}
	var crc = 0xFFFFFFFF;
	for (var i = 0, n = bytes.length; i < n; ++i)
		crc = table[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
	return (crc ^ 0xFFFFFFFF) >>> 0;
};

Zip.prototype = {
	// Adds a text file (stored as UTF-8).
	file: function(name, text) {
		var encoder = new TextEncoder;
		var data = encoder.encode(text || '');
		this.files.push({
			name: encoder.encode(name),
			data: data,
			crc: Zip._crc32(data)
		});
		return this;
	},

	// Generates the archive as Uint8Array.
	generate: function() {
		var now = new Date;
		var time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
		var date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
		var UTF8 = 0x0800; // general purpose flag: names are UTF-8

		var size = 22; // end of central directory
		$.each(this.files, function() {
			size += 30 + this.name.length + this.data.length + 46 + this.name.length;
		});
		var bytes = new Uint8Array(size);
		var view = new DataView(bytes.buffer);
		var pos = 0;
		var u16 = function(value) { view.setUint16(pos, value, true); pos += 2; };
		var u32 = function(value) { view.setUint32(pos, value, true); pos += 4; };
		var raw = function(data) { bytes.set(data, pos); pos += data.length; };

		// local file headers and data
		var offsets = new Array;
		$.each(this.files, function() {
			offsets.push(pos);
			u32(0x04034b50); u16(20); u16(UTF8); u16(0); u16(time); u16(date);
			u32(this.crc); u32(this.data.length); u32(this.data.length);
			u16(this.name.length); u16(0);
			raw(this.name);
			raw(this.data);
		});

		// central directory
		var centralStart = pos;
		$.each(this.files, function(i) {
			u32(0x02014b50); u16(20); u16(20); u16(UTF8); u16(0); u16(time); u16(date);
			u32(this.crc); u32(this.data.length); u32(this.data.length);
			u16(this.name.length); u16(0); u16(0); u16(0); u16(0); u32(0);
			u32(offsets[i]);
			raw(this.name);
		});
		var centralSize = pos - centralStart;

		// end of central directory
		u32(0x06054b50); u16(0); u16(0);
		u16(this.files.length); u16(this.files.length);
		u32(centralSize); u32(centralStart); u16(0);

		return bytes;
	},

	// Generates the archive as data URL.
	toDataURL: function() {
		var bytes = this.generate();
		var binary = '';
		for (var i = 0, n = bytes.length; i < n; i += 0x8000)
			binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
		return 'data:application/zip;base64,' + btoa(binary);
	}
};
