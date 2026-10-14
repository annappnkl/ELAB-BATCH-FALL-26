import {mkdirSync,writeFileSync,cpSync} from 'node:fs';
import {adminPage} from '../deployment/lib/admin.js';
import {batchPage} from '../deployment/lib/pages.js';
const out=new URL('../local-preview/',import.meta.url);
mkdirSync(out,{recursive:true});
cpSync(new URL('../deployment/public/assets/',import.meta.url),new URL('assets/',out),{recursive:true});
cpSync(new URL('../deployment/public/styles.css',import.meta.url),new URL('styles.css',out));
const banner='<div style="padding:12px 24px;background:#eee6ff;font:14px system-ui">Local preview · <a href="admin.html">Admin</a> · <a href="lead.html">Lead</a> · <a href="midterm.html">Midterm partner</a> · <a href="final.html">Final partner</a> · <a href="partner.html">Both packages</a> · Admin changes are disabled.</div>';
const views={admin:adminPage('preview').replace(/<script[\s\S]*?<\/script>/g,'').replaceAll('<button','<button disabled'),lead:batchPage(),partner:batchPage({partner:true,package:'both'}),midterm:batchPage({partner:true,package:'midterm'}),final:batchPage({partner:true,package:'final'})};
const localAssets=html=>html.replaceAll('href="/styles.css"','href="styles.css"').replaceAll('src="/assets/','src="assets/');
for(const [name,source] of Object.entries(views)){
 const html=source.replaceAll('href="/styles.css"','href="styles.css"').replaceAll('src="/assets/','src="assets/').replaceAll('href="/?preview=partner&package=midterm"','href="midterm.html"').replaceAll('href="/?preview=partner&package=final"','href="final.html"').replaceAll('href="/?preview=partner"','href="partner.html"').replaceAll('href="/?preview=teaser"','href="lead.html"').replace('<main',banner+'<main');
 writeFileSync(new URL(name+'.html',out),html);
}
// Keep the standalone copies in sync with the same page renderer.
for(const [file,html] of [['../deployment/private/teaser.html',views.lead],['../deployment/private/index.html',views.partner]])writeFileSync(new URL(file,import.meta.url),html);
for(const [file,html] of [['../site/lead.html',views.lead],['../site/index.html',views.lead]])writeFileSync(new URL(file,import.meta.url),localAssets(html));
cpSync(new URL('../deployment/public/assets/',import.meta.url),new URL('../site/assets/',import.meta.url),{recursive:true});
cpSync(new URL('../deployment/public/styles.css',import.meta.url),new URL('../site/styles.css',import.meta.url));
console.log('Exported Lead, Midterm, Final, combined partner and Admin previews.');
