import ace from 'ace-builds';
import modeLiquidUrl from 'ace-builds/src-noconflict/mode-liquid?url';
import themeMonokaiUrl from 'ace-builds/src-noconflict/theme-monokai?url';
import themeTomorrowUrl from 'ace-builds/src-noconflict/theme-tomorrow?url';
import snippetsLiquidUrl from 'ace-builds/src-noconflict/snippets/html?url';
import searchboxUrl from 'ace-builds/src-noconflict/ext-searchbox?url';
import 'ace-builds/src-noconflict/ext-language_tools';
// The styles of the editor and of both themes, as files: Tower's Content
// Security Policy does not allow the <style> elements Ace would add
import 'ace-builds/css/ace.css';
import 'ace-builds/css/theme/monokai.css';
import 'ace-builds/css/theme/tomorrow.css';

ace.config.set('useStrictCSP', true);

ace.config.setModuleUrl('ace/mode/liquid', modeLiquidUrl);
ace.config.setModuleUrl('ace/theme/monokai', themeMonokaiUrl);
ace.config.setModuleUrl('ace/theme/tomorrow', themeTomorrowUrl);
ace.config.setModuleUrl('ace/snippets/liquid', snippetsLiquidUrl);
ace.config.setModuleUrl('ace/ext/searchbox', searchboxUrl);
ace.require('ace/ext/language_tools');

/**
 * Options of every editor of templates
 */
export const ACE_OPTIONS = {
	// Ace has no worker for Liquid, and the policy allows none
	useWorker: false,
	enableBasicAutocompletion: true,
	enableSnippets: true,
	enableLiveAutocompletion: true,
	showPrintMargin: false,
	// No automatic closing: it turns {{ into {{} and leaves stray braces
	behavioursEnabled: false,
};

export default ace;
