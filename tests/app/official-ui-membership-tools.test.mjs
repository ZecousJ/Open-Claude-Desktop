import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {toolsOfferRules} from '../../scripts/official-host/vendor-offers-tools.mjs';

const rule=name=>toolsOfferRules.find(r=>r.name===name);
const jsx=(type,props)=>({type,props});
function component(name,fn,host,extra={}) {
 const source=rule(name).after.split('\nfunction __claudexVendor')[0];
 const vendors=[...rule(name).after.matchAll(/\b(__claudexVendor\w+)\b/g)].map(m=>m[1]);
 const context={__claudexHostOffersDisabled:()=>host,c:jsx,d:jsx,o:jsx,y:jsx,K:'message',Q:'message',X:'message',z:'message',xn:'docs',...Object.fromEntries(vendors.map(v=>[v,v])),...extra};
 vm.createContext(context);vm.runInContext(source,context);
 return props=>context[fn](props);
}

test('sharing removes commercial options while retaining the real sharing branch',()=>{
 const expression=rule('hide-conversation-sharing-team-offer').after.trim().replace(/^P = /,'').replace(/,$/,'');
 const available=vm.runInNewContext(`(__host,b,x)=>${expression}`);
 for(const b of [false,true])for(const x of [false,true]) {
  assert.equal(available(true,b,x),false);
  assert.equal(available(false,b,x),!b&&x);
 }
 const skill=rule('keep-sharing-capability-without-commercial-option').after.trim().replace(/^l = /,'').replace(/;$/,'');
 const offered=vm.runInNewContext(`(__host,o,i,s,c)=>${skill}`);
 assert.equal(offered(false,false,{isAvailable:false},true,true),true);
 assert.equal(offered(true,false,{isAvailable:false},true,true),false);
 assert.equal(offered(false,false,{isAvailable:true},true,true),false);
 assert.equal(offered(false,true,{isAvailable:false},true,true),false);
 const plugin=rule('hide-plugin-share-offer-mode').after.trim().replace(/^p = /,'').replace(/;$/,'');
 const mode=vm.runInNewContext(`(__host,vn,i,f,u,e)=>${plugin}`);
 for(const host of [false,true]) {
  let calls=0;
  assert.equal(mode(host,value=>{calls++;return value;},true,false,false,true),!host);
  assert.equal(calls,1);
  assert.equal(mode(host,value=>value,true,false,true,true),false);
 }
});

test('Computer Use and skills keep real policy, OS and account restrictions',()=>{
 for(const host of [false,true]) {
  const render=component('computer-use-unavailable-without-commercial-cta','ae',host);
  for(const kind of ['plan','organization','account','compliance','os_version']) {
   const props={labelId:'toggle',reason:{kind,version:15}},out=render(props);
   assert.equal(out.props.reason.kind,host&&kind==='plan'?'account':kind);
   assert.equal(out.props.labelId,'toggle');
   if(!(host&&kind==='plan'))assert.equal(out.props,props);
  }
  const props={reason:'plan',ariaName:'skill'};
  assert.equal(component('show-neutral-unavailable-skill-permission','Pe',host)(props).props.reason,host?'unavailable':'plan');
 }
});

test('read-only artifacts retain status and hidden banners stay hidden',()=>{
 const render=component('artifact-read-only-without-subscription-offer','Zr',true);
 assert.equal(render({shown:false}),null);
 const out=render({shown:true,className:'banner'});
 assert.equal(out.props.role,'status');assert.equal(out.props.className,'banner');
 assert.equal(out.props.children.props.id,'djNL6DWBKa');assert.equal(out.props.action,undefined);
 const props={shown:true};assert.equal(component('artifact-read-only-without-subscription-offer','Zr',false)(props).props,props);
 assert.equal(rule('artifact-frame-no-commercial-action').after.trim(),'children: null,');
});

test('directory refusals keep access explanations and the documentation action',()=>{
 for(const host of [false,true])for(const reason of ['free_upsell','no_permission','unsupported_org']) {
  const props={reason,isPersonalOrg:false};
  const title=component('directory-neutral-blocked-heading','gn',host)(props);
  assert.equal(title.type,host&&reason==='free_upsell'?'message':'__claudexVendorDirectoryHeading');
  const description=component('directory-preserve-permissions-without-paid-promotion','_n',host)(props);
  assert.equal(description.type,host&&reason!=='unsupported_org'?'p':'__claudexVendorDirectoryDescription');
 }
 let clicked;
 const docs=component('directory-no-commercial-cta','vn',true)({reason:'free_upsell',onCta:value=>clicked=value});
 assert.equal(docs.type,'docs');docs.props.onClick();assert.equal(clicked,'developer_docs');
});

test('connector limit guidance remains actionable in English and Chinese',()=>{
 for(const locale of ['en-US','zh-Hans']) {
  const source=rule('connector-form-limit-copy-component').after.split('\nfunction ph')[0];
  const context={__claudexHostOffersDisabled:()=>true,Ot:()=>({locale,formatMessage:m=>m.defaultMessage})};
  vm.createContext(context);vm.runInContext(source,context);
  assert.match(context.__claudexConnectorFormLimitCopy(),locale==='zh-Hans'?/数量上限.*移除/:/limit.*Remove/);
 }
});

test('feature previews retain usable actions and remove only the commercial action',()=>{
 for(const host of [false,true]) {
  const source=rule('feature-preview-strip-commercial-action').after.split('var __claudexFeaturePreviewCard')[0];
  const context={__claudexHostOffersDisabled:()=>host,o:fn=>fn,a:jsx,__claudexFeaturePreviewCard:'preview'};
  vm.createContext(context);vm.runInContext(source,context);
  const props={card:{upgradeAction:{href:'/upgrade'},singleAction:{href:'/messages'},items:[{id:'connector'}]},width:'full'};
  const out=context.B(props);
  assert.equal(!!out.props.card.upgradeAction,!host);
  assert.equal(out.props.card.singleAction,props.card.singleAction);assert.equal(out.props.card.items,props.card.items);
  if(!host)assert.equal(out.props,props);
 }
});
