# Wizdler

Recognizes WSDL information on the page to show you the available services and
operations. Click the operation to generate the SOAP requests and view
the response. By clicking the service, you can download WSDL and external XSD
files in single ZIP file.

## Permissions

Your data on all websites
:	Used to check whether the current website contains the WSDL definition,
	to download the imported XSD files and to send the SOAP requests from
	the editor to the service.

Storage
:	The WSDL and XSD files are handed over from the popup to the editor tab
	in the session storage of the extension. They are removed as soon as the
	editor reads them (or after 10 minutes) and never leave the browser.

We do not collect nor send any information. Requests are sent only to the
addresses from the WSDL (or the address you enter in the editor).

Cookies and HTTP authentication are sent only to the site the WSDL comes from.
When the editor sends a request to another site, the address is highlighted and
no cookies are sent, unless you turn on *Send cookies to other sites* in the
menu next to the Go button (for the current editor tab only). The Referer
header is never sent.

To use Wizdler with local WSDL files (`file://`), enable *Allow access to file
URLs* in the extension details. Imported XSD files are read from the local disk
only when the WSDL itself is a local file.

## Features

-	View WSDL information in a comprehensible tree.
-	Download WSDL and its related XSD definitions in a single ZIP file.
-	Generate a sample SOAP request for a specified operation.
-	Edit and send the request to view the response.

## Credits

-	Ace - Ajax.org Cloud9 Editor for editing the request with syntax highlighting.
-	Bootstrap, from Twitter - CSS styles of the editor.
-	jQuery - Fast and concise JavaScript Library that simplifies HTML document traversing, event handling, animating, and Ajax interactions for rapid web development.
-	vkBeautify - JavaScript plugin to pretty-print or minify text in XML, JSON and CSS formats.
-	Equivalent XML JS - Equivalent XML JS is designed to ease the process of testing XML output.