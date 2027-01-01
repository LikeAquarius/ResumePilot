const template = await (await fetch(chrome.runtime.getURL('popup.html'))).text();
const page = new DOMParser().parseFromString(template, 'text/html');
document.body.replaceChildren(...page.body.children);
await import('./popup.js');
