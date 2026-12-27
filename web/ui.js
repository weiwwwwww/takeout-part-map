const get = id => document.getElementById(id);
const make = (tag, name = '', text = '') => {
  const el = document.createElement(tag);
  if (name) el.className = name;
  if (text) el.textContent = text;
  return el;
};
const span = (name, text) => make('span', name, text);
const mono = (s, cls = '') => make('code', cls, s);
const action = (name, text, run) => {
  const btn = make('button', name, text);
  btn.type = 'button';
  btn.onclick = run;
  return btn;
};
const set = (id, text) => { get(id).textContent = text; };
const attrs = (id, text) => get(id).setAttribute('aria-label',text);
const parseLang = () => window.location.hash === '#zh' ||
  (window.location.hash !== '#en' && navigator.language.toLowerCase().startsWith('zh'));
let zh = parseLang();
const t = (en, cn) => zh ? cn : en;
const count = n => n.toLocaleString(zh ? 'zh-CN' : 'en-US');
const PAGE = 10;
const byId = new Map();
const related = new Map();
const state = { demo:true, report:null, selected:null, view:'all', selectedRow:null, page:0 };
let session = 0, timer;
const fullPath = s => {
  const el = mono(s, 'path');
  el.dir = 'auto';
  return el;
};
const shortName = path => path.slice(path.lastIndexOf('/') + 1);
const folder = path => path.slice(0, Math.max(0,path.lastIndexOf('/')));
const format = {
  all: ['All','全部'], split:['Across ZIPs','跨包配对'], overlap:['Path overlap','路径重叠'],
  review:['Ambiguous','多个候选'], missing:['Media only','只见照片或视频'],
  loose:['JSON only','只见 JSON'], local:['Same ZIP','同一个包']
};
const label = key => t(...format[key]);
const reason = code => t(...({
  FORMAT:['Cannot read the ZIP directory','无法读取 ZIP 目录'],
  LIMIT:['Directory or count limit reached','目录或条目超出限制'],
  VOLUMES:['Unsupported spanned ZIP','不支持分卷压缩格式'],
  IO:['Read failed. Check local availability.','读取失败，请检查文件是否已下载']
})[code]);

function copyText() {
  document.documentElement.lang = t('en','zh-CN');
  document.title = t('Find photos and JSON across ZIPs','跨压缩包查找照片和 JSON') + ' · Takeout Part Map';
  const strings = {
    skip:['Skip to results','跳到结果'], lang:['中文','English'],
    get:['Offline HTML ↓','离线版 ↓'],
    heading:['Which ZIP has the JSON?','照片的 JSON 在哪个包？'],
    intro:['Choose the ZIPs from one Google Photos Takeout export. Match photos to JSON by name, right on this device. No extraction needed.',
      '选中同一批 Google 相册导出的全部 ZIP。在本机按文件名查找，无需解压。'],
    pickText:['Choose ZIP files','选择 ZIP 文件'],
    drag:['Or drop ZIPs here · Stays on this device','也可以把多个 ZIP 拖到这里 · 仅在本机读取'],
    cancel:['Cancel','取消'], groupLabel:['Export series','导出系列'],
    saveLabel:['Export report ↓','导出报告 ↓'],
    counts:['Summary without filenames','导出汇总，不含文件名'],
    private:['Private list with paths','导出含完整路径的清单'],
    sensitive:['Private lists contain archive and file names. Check before sharing.',
      '详细清单含压缩包名和包内路径。请留在本机，分享前仔细检查。'],
    caseLabel:['Photo or video','照片或视频'], ml:['Media ZIP','媒体包'], jl:['JSON ZIP','JSON 包'],
    method:['Matching rules and limits','查看配对规则与限制'],
    foot:['Independent tool · Local analysis · No uploads','独立工具 · 只在本机核对 · 不上传文件'],
    other:['Compare two extracted folders ↗','解压后核对两个文件夹 ↗']
  };
  for (const [id, values] of Object.entries(strings)) set(id,t(...values));
  get('lang').lang = t('zh-CN','en');
  get('find').placeholder = t('Search by album or filename','搜索相册或文件名');
  attrs('find',get('find').placeholder);
  attrs('filters',t('Choose a filter','筛选方式'));
  attrs('focus',t('Selected file','选中文件'));
  attrs('previous',t('Previous page','上一页'));
  attrs('next',t('Next page','下一页'));
  get('methodText').replaceChildren(...[
    ['Choose all parts together. Each selection replaces the previous one. Only ZIP directory records are interpreted. A footer search may read up to the last 65,557 bytes. No extraction, edits, uploads or saved history.',
      '一次选中所有包。每次选择会替换上一批。只解析 ZIP 目录记录，查找尾部标记时最多读取末尾 65,557 字节。不解压、不改写、不上传，也不保存历史。'],
    ['S1, S2, … label export series in this selection. In takeout-DATE-1-002.zip, 1 identifies the series and 002 the part. A new timestamp or series starts a separate group. Unknown names and repeated part numbers stay isolated. The last part number cannot be inferred.',
      'S1、S2 等是本次选择中的系列代号。takeout-日期-1-002.zip 中，1 是系列，002 是包号。时间戳或系列不同就分开。无法识别的名称和重复包号独立核对。只看编号无法判断最后一包是否齐全。'],
    ['Search matches part of a path, ignoring case. Use =Takeout/Google Photos/Coast/ for just that folder, preserving case and excluding subfolders.',
      '普通搜索忽略大小写，可输入部分路径。若只查指定目录，使用 =Takeout/Google Photos/Coast/，区分大小写且不含子目录。'],
    ['Only exact folder and media names within the same series can pair. Supported patterns include photo.jpg.json, photo.jpg.supplemental-metadata.json and suffixes shortened to at least .sup.json. A copy marker can move from photo(1).jpg to photo.jpg.suppl(1).json.',
      '只有同一系列、同一目录、媒体名完全一致才配对。能识别 photo.jpg.json、photo.jpg.supplemental-metadata.json 和最短为 .sup.json 的截短后缀。也能识别 photo(1).jpg 对应 photo.jpg.suppl(1).json。'],
    ['Path overlap compares media and recognized sidecar paths across the entire selection, ignoring case and normalizing Unicode to NFC. It is a warning only. Inspect each series in its own folder. Never merge, overwrite or delete files based on a name match.',
      '路径重叠检查覆盖全部已选 ZIP 的媒体和可识别说明文件。检查时忽略大小写，使用 Unicode NFC 归一化。重名只作提醒，请分开保存每个系列，不要根据名称合并、覆盖或删除原件。'],
    ['No JSON contents, timestamps, EXIF data or photo bytes are compared. An unmatched filename may be truncated or follow another convention. Generic album JSON and other file types are counted separately. Results cannot establish backup completeness.',
      '不比对 JSON 内容、时间、EXIF 或图像内容。未匹配的文件也可能被截短或采用其他命名规则。相册信息 JSON 等其他文件另计。结果无法证明备份完整。'],
    ['Up to 400 independent ZIPs with UTF-8 names, including standard single-disk ZIP64. Up to 250,000 records, 48 MiB per directory and 96 MiB total. No split-volume, encrypted or TAR archives. For large exports use a desktop browser.',
      '最多 400 个独立 ZIP，支持 UTF-8 名称和常规单盘 ZIP64。最多 25 万条记录，单个目录上限 48 MiB，目录总计 96 MiB。分卷格式、加密包及 TAR 不支持。大批量请用电脑浏览器。']
  ].map(a=>make('p','',t(...a))));
}

function loadData(raw, demo) {
  state.demo = demo;
  state.report = buildMap(raw);
  state.selectedRow = null;
  state.view = 'all';
  state.page = 0;
  byId.clear();
  related.clear();
  for (const matches of state.report.overlaps) {
    related.set(fold(matches[0].path),matches);
  }
  for (const p of state.report.parts) byId.set(p.id,p);
  get('inventory').open = false;
  get('needed').open = false;
  get('save').open = false;
  get('find').value = '';
  inventory('');
  filter();
}

function inventory(series) {
  const {parts,series:groups} = state.report;
  set('badge',state.demo ? t('Sample','示例') : t('Your files','本机文件'));
  get('badge').classList.toggle('own',!state.demo);
  set('reset',state.demo ? t('Reset sample','重置示例') : t('Clear files','清除本页选择'));
  const media = parts.reduce((n,p)=>n+p.media,0), json = parts.reduce((n,p)=>n+p.json,0);
  const skipped = parts.reduce((n,p)=>n+p.skipped,0);
  const other = parts.reduce((n,p)=>n+p.other,0);
  const errors = parts.filter(p=>p.error).length;
  const summary=t(
    count(parts.length)+(parts.length===1?' ZIP':' ZIPs')+' · '+count(groups.length)+' series · '+count(media)+' media · '+count(json)+' JSON',
    count(parts.length)+' 包 · '+count(groups.length)+' 系列 · '+count(media)+' 媒体 · '+count(json)+' JSON'
  );
  set('summary',summary);
  const picker = get('series');
  picker.replaceChildren(new Option(t('All series','全部系列'),''));
  const body = get('parts');
  body.replaceChildren();
  const warnings = [];
  if (errors) warnings.push(t(count(errors)+' unreadable ZIP(s)',count(errors)+' 个包未能读取'));
  if (skipped) warnings.push(t(count(skipped)+' skipped entries',count(skipped)+' 条未读取'));
  const unknown = parts.filter(p=>!p.batch).length;
  if (unknown) warnings.push(t(unknown+' unknown name(s), isolated',unknown+' 个包名无法识别，已独立核对'));
  for (const group of groups) {
    const title=group.sid+'  ·  '+(group.batch || t('Standalone','独立包'));
    picker.append(new Option(title,group.sid));
    const section = make('section','group');
    section.append(make('h3','',title));
    if(group.gaps.length) {
      const list=showGaps(group.gaps);
      const message=t('Number gap in '+group.sid+' · '+list,group.sid+' 未见包号 '+list);
      warnings.push(message.length>58 ? t('Number gaps in ','编号有缺口 ')+group.sid : message);
      section.append(make('p','gap',message));
    }
    if(group.repeated.length) {
      warnings.push(t('Repeated number in '+group.sid,group.sid+' 包号重复'));
      section.append(make('p','gap',t('Repeated numbers, kept apart · ','以下包号重复，已分开核对 · ')+group.repeated.join(', ')));
    }
    for(const p of group.parts) {
      const r=make('div','part');
      r.append(mono(p.id),fullPath(p.name),span(p.error?'gap':'muted',p.error ? reason(p.error) :
        t(p.media+' media · ',p.media+' 媒体 · ')+p.json+' JSON'+(p.skipped?t(' · '+p.skipped+' skipped',' · 跳过 '+p.skipped):'')+(p.zip64?' · ZIP64':'')));
      section.append(r);
    }
    body.append(section);
  }
  body.append(make('p','limit',t(
    'Other files outside matching rules · '+count(other)+'. Compare these part numbers with your download list, including the final part.',
    '其他文件共 '+count(other)+' 个，未参加配对。请对照导出清单核实包号，包括最后一包。')));
  picker.value=series;
  get('inventory').classList.toggle('attention',!!warnings.length);
  const shown=warnings.slice(0,2).join(' · ')+(warnings.length>2?' +'+(warnings.length-2):'');
  const note=t('Check your list.','请核对。');
  set('warning',warnings.length?shown+' · '+note:t('Check all selected part numbers against the export list.','请对照导出清单核对所有包号。'));
  set('seeAll',t('ZIP inventory','查看压缩包'));
}

function filter(hold = false) {
  clearTimeout(timer);
  timer=0;
  state.selected = selectRows(state.report, {
    view:state.view, query:get('find').value, series:get('series').value
  });
  const s = state.selected;
  if (!hold || !s.rows.includes(state.selectedRow)) {
    state.page = 0;
    state.selectedRow = s.rows[0];
  }
  const buttons = get('filters');
  buttons.replaceChildren();
  for (const key of VIEWS) {
    const option=action('',label(key),()=>{
      state.view=key;
      filter();
      get('filters').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    });
    option.dataset.view=key;
    option.setAttribute('aria-pressed',String(key===state.view));
    option.append(span('total', count(s.counts[key])));
    buttons.append(option);
  }
  set('totals', t(
    count(s.rows.length)+(s.rows.length===1?' case':' cases')+' · '+count(s.media)+' media · '+count(s.json)+' JSON',
    count(s.rows.length)+' 组 · '+count(s.media)+' 媒体 · '+count(s.json)+' JSON'
  ));
  set('scope', t('Export '+count(s.rows.length)+(s.rows.length===1?' case':' cases')+' as JSON.','按当前筛选导出 '+count(s.rows.length)+' 组结果。'));
  get('private').disabled=!s.rows.length;
  get('needed').hidden=!s.parts.length;
  get('needed').open=false;
  set('keep',t('ZIPs to check','对应压缩包')+'  ·  '+s.parts.length);
  get('filesNeeded').replaceChildren(...s.parts.map(p=>{
    const node=make('div','part');
    node.append(mono(p.id), fullPath(p.name));
    return node;
  }));
  table();
}

function chip(entries,type) {
  const unique = [...new Set(entries.map(e=>e.part))];
  if (!unique.length) return span('chip empty','—');
  return mono(unique.length > 1 ? unique.length+' ZIPs' : unique[0], 'chip '+type);
}

function focusWhenNarrow(id) {
  if (!matchMedia('(max-width: 880px)').matches) return;
  const el=get(id);
  el.focus({ preventScroll:true });
  el.scrollIntoView({ block:'start' });
}

function table() {
  const { rows }=state.selected;
  const start=PAGE*state.page;
  const list=get('rows');
  list.replaceChildren();
  for (const row of rows.slice(start,start+PAGE)) {
    const btn=action('record','', () => {
      state.selectedRow=row;
      for(const el of list.children) el.setAttribute('aria-pressed',String(el===btn));
      detail();
      focusWhenNarrow('focus');
    });
    const name=span('entry');
    const title=span('short',shortName(row.target));
    title.dir='auto';
    const path=folder(row.target);
    const folderText=span('folder',path ? shortName(path) : t('Top level','根目录'));
    const line=span('secondary');
    line.append(folderText,span('flag '+row.status,label(row.status)));
    if(row.overlap) {
      const mark=span('over','!');
      mark.title=label('overlap');
      line.append(mark);
    }
    name.append(title,line);
    btn.append(name,chip(row.media,'media'),chip(row.json,'json'));
    btn.setAttribute('aria-pressed',String(state.selectedRow===row));
    btn.setAttribute('aria-label',[
      row.target,label(row.status),row.overlap?label('overlap'):'',
      t('Media ZIP ','媒体包 ')+btn.children[1].textContent,t('JSON ZIP ','JSON 包 ')+btn.children[2].textContent
    ].filter(Boolean).join(' · '));
    list.append(btn);
  }
  if (!rows.length) {
    const empty = make('div','emptyState');
    const none = !state.report.rows.length;
    empty.append(make('h3','',none?t('No recognized media or sidecars','没有可识别的媒体或说明文件'):
      t('Nothing matches these filters','当前筛选下没有结果')));
    if (!none) empty.append(action('quiet',t('Show all cases','显示全部结果'),clearFilters));
    else empty.append(make('p','',t('Open the ZIP inventory to check read errors and other files.','展开压缩包清单，检查读取错误和其他类型的文件。')));
    list.append(empty);
  }
  const pages=Math.ceil(rows.length/PAGE);
  get('paging').hidden=pages<=1;
  get('previous').disabled=state.page===0;
  get('next').disabled=state.page>=pages-1;
  set('position', (state.page+1)+' / '+pages);
  detail();
}

function side(row,key) {
  const entries=row[key];
  const node=make('div','stop '+key);
  const title=make('div','stopTitle');
  title.append(span('dot'),span('',key==='media'?t('Photo or video','照片或视频'):t('JSON candidate','配套 JSON 候选')));
  if(entries.length) title.append(chip(entries,key));
  node.append(title);
  if(!entries.length) node.append(make('p','absent',t('No name match in this series','这个系列中未匹配到名称')));
  const max=40;
  for(const [i,e] of entries.slice(0,max).entries()){
    const p=byId.get(e.part);
    const block=make('div','where');
    if(entries.length>1)block.append(mono(e.part+' · '+(i+1),'badge'));
    block.append(fullPath(p.name),span('component',shortName(e.path)));
    node.append(block);
  }
  if(entries.length>max)node.append(make('p','absent',t('More entries in the private export.','其余条目可查看详细清单。')));
  return node;
}

function detail() {
  const row=state.selectedRow, panel=get('focus');
  panel.replaceChildren();
  panel.hidden=!row;
  if(!row)return;
  const top=make('div','trace');
  top.append(span('',row.sid+'  /  '+label(row.status)));
  const back=action('back',t('↑ Results','↑ 返回列表'),()=>{
    const active=get('rows').querySelector('[aria-pressed=true]');
    active?.focus({preventScroll:true});
    active?.scrollIntoView({block:'center'});
  });
  top.append(back);
  const name=make('h2','',shortName(row.target));
  name.dir='auto';
  const f=folder(row.target);
  const guide=make('div','rail');
  guide.append(side(row,'media'),side(row,'json'));
  const messages={
    split:['Keep both ZIPs with this series. The media and its JSON candidate are in different parts.',
      '请保留这一系列里的两个压缩包。媒体和配套 JSON 候选分别在不同的包里。'],
    local:['The two names are in the same ZIP. Inspect their contents before importing.',
      '两个名称都在同一个压缩包里。导入前请检查实际内容。'],
    loose:['The title above is the expected media name. Check other parts in this series or look for renamed files.',
      '上方显示的是推算出的媒体文件名。请补选同一系列的其他包，或检查照片是否改过名。'],
    missing:['Try the remaining parts in this series. Some exports use a different JSON naming scheme.',
      '可补选同一系列的其他包。也可能是导出时采用了其他 JSON 命名方式。'],
    review:['Several names fit. Keep every candidate and inspect the JSON titles. No automatic choice was made.',
      '多个文件符合规则。请全部保留，再核对 JSON 内的标题。这里没有自动选定。']
  };
  panel.append(top,name,fullPath(f || '/'));
  if (f && f.length <= 248) {
    panel.append(action('album',t('List ZIPs for this folder →','查看这个目录用到的包 →'),()=>{
      get('series').value=row.sid;
      get('find').value='='+f+'/';
      state.view='all';
      filter();
      get('needed').open=true;
      get('keep').focus({preventScroll:true});
      get('work').scrollIntoView({block:'start'});
    }));
  }
  panel.append(guide,make('p','outcome',t(...messages[row.status])));
  if(row.overlap) {
    const note=make('aside','collision');
    note.append(make('strong','',t('Path overlap','路径重叠')),make('p','',t(
      'A media or JSON path repeats in your selection. These can be different files. Keep ZIPs in separate folders.',
      '已选文件中有重复的媒体或 JSON 路径。内容可能不同，请分别解压到独立文件夹。')));
    const checked = new Set(), matches = new Set();
    const others = new Set(), seen = new Set();
    for(const entry of [...row.media,...row.json])checked.add(entry);
    for(const entry of checked){
      const group=related.get(fold(entry.path));
      if(!group || seen.has(group))continue;
      seen.add(group);
      for(const other of group){
        matches.add(other.part);
        if(!checked.has(other))others.add(other.part);
      }
    }
    const ids=[...matches];
    note.append(mono(ids.slice(0,8).join(' / ')+(ids.length>8?' +'+(ids.length-8):''),'affected'));
    if(others.size && row.target.length<=250) {
      note.append(action('compare',t('Compare paths →','对照重名路径 →'),()=>{
        get('series').value='';
        get('find').value=row.target;
        state.view='overlap';
        filter();
        get('work').focus({preventScroll:true});
        get('work').scrollIntoView({block:'start'});
      }));
    }
    panel.append(note);
  }
}

function clearFilters() {
  get('find').value='';
  get('series').value='';
  state.view='all';
  filter();
}

function exportData(paths) {
  if (timer) filter(true);
  const json=plan(state.report,state.selected,paths);
  const link=make('a');
  const body=new Blob([JSON.stringify(json,null,2)+'\n'],{type:'application/json'});
  const url=URL.createObjectURL(body);
  link.href=url;
  link.download=(state.demo?'sample-':'')+(paths?'private-takeout-paths.json':'takeout-counts.json');
  document.body.append(link);
  link.click();
  link.remove();
  get('save').open=false;
  get('saveLabel').focus();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

function setBusy(on) {
  get('progress').hidden=!on;
  get('pick').disabled=on;
  get('reset').disabled=on;
  get('save').open=false;
  document.querySelector('main').classList.toggle('busy',on);
  for (const area of document.querySelectorAll('.desk,.tools,.filters,.needed')) area.inert=on;
}
function fail(message) {
  set('notice',message+' '+t('The previous results are still shown.','下方保留的是此前结果。'));
  get('notice').hidden=false;
}
async function choose(list) {
  const files=Array.from(list);
  if(!files.length||!get('progress').hidden)return;
  if(files.length>LIMITS.archives||files.some(f=>!/\.zip$/i.test(f.name))) {
    fail(t('Choose 1–400 ZIP files only.','请一次选择 1 至 400 个 ZIP 文件。'));
    return;
  }
  const id=++session;
  setBusy(true);
  get('notice').hidden=true;
  get('meter').max=files.length;
  const paint=()=>new Promise(resolve=>setTimeout(resolve,0));
  try {
    const list=await scanParts(files.map(file=>({
      name:file.name,
      directory:room=>readDirectory(fromBlob(file),room)
    })),async index=>{
      if(session!==id)throw Error('cancel');
      get('meter').value=index;
      set('working',t('Reading ZIP ','正在读取 ')+(index+1)+' / '+files.length);
      await paint();
      if(session!==id)throw Error('cancel');
    });
    if(session!==id)return;
    get('meter').value=files.length;
    set('working',t('Matching filenames…','正在核对文件名…'));
    await paint();
    if(session!==id)return;
    loadData(list,false);
    if(list.every(x=>x.error))get('inventory').open=true;
    get('inventory').scrollIntoView({block:'nearest'});
  } catch {
    if(session===id)fail(t('Unable to finish this selection. Try fewer ZIPs.','这批文件未能处理完，请减少包数后再试。'));
  } finally {
    if(session===id)setBusy(false);
  }
}

get('files').onchange=event=>{
  const files=Array.from(event.target.files || []);
  event.target.value='';
  choose(files);
};
get('pick').onclick=()=>get('files').click();
get('cancel').onclick=()=>{
  session++;
  setBusy(false);
  get('pick').focus();
};
get('reset').onclick=()=>{
  get('notice').hidden=true;
  loadData(sampleParts(),true);
};
for(const kind of ['dragover','drop']) document.addEventListener(kind,event=>{
  if(!event.dataTransfer?.types.includes('Files'))return;
  event.preventDefault();
  get('drop').classList.toggle('overFile',kind==='dragover');
  if(kind==='drop')choose(event.dataTransfer.files);
});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)get('drop').classList.remove('overFile')});
get('find').oninput=()=>{
  clearTimeout(timer);
  timer=setTimeout(()=>{timer=0;filter()},130);
};
get('series').onchange=()=>filter();
function shift(delta){
  state.page+=delta;
  state.selectedRow=state.selected.rows[state.page*PAGE];
  table();
  const active=get('rows').querySelector('[aria-pressed=true]');
  active?.focus({preventScroll:true});
  active?.scrollIntoView({block:'center'});
}
get('next').onclick=()=>shift(1);
get('previous').onclick=()=>shift(-1);
get('counts').onclick=()=>exportData(false);
get('private').onclick=()=>exportData(true);
document.addEventListener('click',event=>{
  if(!get('save').contains(event.target))get('save').open=false;
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&get('save').open) {
    get('save').open=false;
    get('saveLabel').focus();
  }
});
function refreshLanguage(){
  zh=parseLang();
  const sid=get('series').value;
  copyText(); inventory(sid); filter(true);
}
get('skip').onclick=e=>{
  e.preventDefault();
  get('work').focus();
  get('work').scrollIntoView({ block:'start' });
};
get('lang').onclick=()=>{
  window.location.hash=t('zh','en');
  if(zh!==parseLang())refreshLanguage();
};
window.addEventListener('hashchange',()=>{if(zh!==parseLang())refreshLanguage()});
copyText();
loadData(sampleParts(),true);
