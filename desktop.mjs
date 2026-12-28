import './lib/offline.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {importChapters} from './lib/archive.mjs';
import {validBook,readJSON,writeJSON} from './lib/story.mjs';

try { os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
const book=process.argv[2];
const folder=path.join(import.meta.dirname,'books',book||'');
if(!validBook(book)||!fs.existsSync(path.join(folder,'series.json'))) throw Error('Select a series first.');
const input=path.join(folder,'input');
fs.mkdirSync(input,{recursive:true});
const digest=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function add(file){
  if(!/\.(zip|cbz|png|jpe?g|webp)$/i.test(file)||!fs.statSync(file).isFile())
    throw Error('Choose a ZIP, CBZ, PNG, JPEG or WebP file.');
  const dest=path.join(input,path.basename(file));
  const size=fs.statSync(file).size;
  if(size>700e6)throw Error('Extract this large file manually. '+path.basename(file));
  if(fs.existsSync(dest)){
    if(fs.statSync(dest).size===size&&digest(file)===digest(dest))return;
    throw Error('A different file already has this name. Rename the new file first. '+path.basename(file));
  }
  const temp=path.join(folder,'.import-'+process.pid);
  fs.copyFileSync(file,temp,fs.constants.COPYFILE_EXCL);
  try {fs.renameSync(temp,dest);} finally {fs.rmSync(temp,{force:true});}
}
try{
  const files=JSON.parse(fs.readFileSync(0,'utf8').replace(/^\uFEFF/,''));
  for(const file of files){
    const existed=fs.existsSync(path.join(input,path.basename(file)));
    add(file);
    if(/\.(zip|cbz)$/i.test(file)){
      try {importChapters(input,path.basename(file));}
      catch(error){
        if(!existed)fs.unlinkSync(path.join(input,path.basename(file)));
        throw error;
      }
    }
  }
  importChapters(input);
  const preset=process.argv[3];
  if(preset==='manga'||preset==='classic'){
    const config=path.join(import.meta.dirname,'settings.json');
    const settings=readJSON(config);
    if(settings.lettering!==preset)writeJSON(config,{...settings,lettering:preset});
  }
  process.argv=[process.execPath,path.join(import.meta.dirname,'main.mjs'),'--book',book,'--new-only'];
  await import('./main.mjs');
}catch(error){console.error(error.message);process.exitCode=1;}
