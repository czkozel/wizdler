1.6
	- Removed old third-party scripts (Bootstrap 2 plugins, JSZip, antiscroll,
	  jquery-mousewheel, jquery-throttle): tabs, menu and ZIP download are
	  implemented in a few lines, the popup uses native scrolling
	- Stricter content security policy (only own files, no remote content,
	  no frames, no workers, forms only to PayPal)
	- Cookies and HTTP authentication are sent only to the site the WSDL comes
	  from; for other sites they can be turned on in the editor menu
	- The editor highlights the address when the request goes to another site
	- The Referer header is never sent; responses are not cached
	- The content script ignores ordinary HTML pages
	- ZIP download: file names without doubled extension
1.5
	- Based on the Manifest V3 version of the original project
	- The popup hands the WSDL and XSD files over to the editor, so the editor
	  works for local files and pages behind a login, and survives reloading
	- Removed the "tabs" permission and the web accessible resources; added
	  a strict content security policy
	- Only the extension pages may ask the service worker to open the editor
	- Imported XSD files are resolved as URLs; a WSDL from the web cannot import
	  local files
	- Imports from all schemas in the WSDL are loaded (each file once), so the
	  ZIP download contains the XSD files too
	- SOAP 1.1: quoted SOAPAction header; SOAP 1.2: the action is sent in the
	  Content-Type header; the Content-Type header is not duplicated anymore
	- Parts referring to a type (RPC and document style) are generated from
	  the type; the "parts" attribute of soap:body is respected
	- RPC style: wrapper in the soap:body namespace, unqualified part accessors
	- Fixed crash on recursive schema types ("elem.clone is not a function")
	  and wrong output when one element was used in more places
	- Unprefixed type names in schemas with the default XSD namespace work
	- A part that cannot be generated is reported by a comment, the rest of the
	  message is still generated
	- Editor shows the HTTP status and any response (non-XML too), the Go
	  button is disabled while the request is running
	- Popup shows a message instead of an empty window when there is no WSDL
	- jQuery updated from 1.7.2 to 3.8.0; mousewheel plugin adapted
	  ($.event.handle was removed in jQuery 1.9)
0.0.0.13
	- Better XML recognition (works with XML Tree extension now)
0.0.0.12
	- SOAP headers support
	- Optional simple elements are marked with questionmark
	- Compressed CSS
	- Small tweaks
0.0.0.11
	- XSD imports are not downloaded to show the popup as they are not needed
0.0.0.10
	- Displays title in the editor tab
0.0.0.9
	- Support for RPC style
	- Relative URLs support form XSD imports
	- Automated tests
	- Fixed issues for Chrome 22
0.0.0.8
	- Fixed typo
0.0.0.7
	- Handle missing schema information
	- Support multiple schema elements in WSDL
	- Better RPC type handling
0.0.0.6
	- Complex types handling
0.0.0.5
	- Content-Type header sent correctly for SOAP 1.1 and 1.2
0.0.0.4
	- Handled no endpoint set
0.0.0.3
	- Fixed invalid JSZip.js reference
0.0.0.2
	- Second upload
0.0.0.1
	- First upload
	
TODO:
	- wsdl:import
	- settings for editor (tab size, themes, line numbers, ...)
	- download as local (modify references so the WSDL can be imported locally)
	- optional output formatting
	- GET, POST
	- RPC type
	- namespace table
	- autocomplete

XSD include: http://www.predic8.com:8080/material/ArticleService?wsdl
XSD type extension: http://www.predic8.com:8080/crm/CustomerService?wsdl
XSD optional: http://www.bccs.uni.no/~pve002/wsdls/ebi-mafft.wsdl
HTTP port: http://www.thomas-bayer.com/axis2/services/BLZService?wsdl