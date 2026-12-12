/** Original error component backed by scoped project retry operations. */
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import ts from 'typescript';
// @ts-expect-error Build-time JavaScript helper has no declaration file.
import {resolveOfficial18Root} from '../scripts/official-ui-packaged-resources.mjs';
// @ts-expect-error Build-time pinned JavaScript helper has no declaration file.
import {deriveOfficialUiHostProjectKnowledgeModule} from '../scripts/official-ui-host-project-knowledge.mjs';
const source=fs.readFileSync('scripts/official-host/project-knowledge-error.mjs','utf8');
const props={projectUuid:'project',organizationUuid:'org',accountUuid:'owner'};
function fixture({errors=[true,false,false],locale='en-US',wait=Promise.resolve(),reject=false,earlyReject=false}:{errors?:boolean[],locale?:string,wait?:Promise<unknown>,reject?:boolean,earlyReject?:boolean}={}){
 let state=false,cleanup:undefined|(()=>void);const updates:boolean[]=[],calls:any[]=[];
 const refs=[{current:null},{current:true}];let index=0;
 const query=(kind:string,error:boolean)=>({isError:error,refetch:async(options:unknown)=>{calls.push([kind,options]);if(earlyReject&&kind==='docs')throw Error('inert early failure');await wait;if(reject)throw Error('SECRET upstream failure');return{isError:error}}});
 const hooks:any={useState:()=>[state,(value:boolean)=>{state=value;updates.push(value)}],useRef:()=>refs[index++],useEffect:(effect:()=>()=>void)=>{if(!cleanup)cleanup=effect()},useIntl:()=>({locale,formatMessage:({defaultMessage}:any)=>defaultMessage}),Status:'official-status',useDocs:(_id:string,enabled:boolean)=>{assert.equal(enabled,false);return query('docs',errors[0])},useFiles:(_id:string,enabled:boolean)=>{assert.equal(enabled,false);return query('files',errors[1])},useQueryClient:()=>({refetchQueries:async(...args:any[])=>{calls.push(['syncs',...args]);await wait;if(reject)throw Error('SECRET upstream failure')}}),syncQueryName:'project_sync_list',jsx:(tag:any,props:any,key:any)=>({tag,props,key}),jsxs:(tag:any,props:any)=>({tag,props})};
 const mod=new Function(...Object.keys(hooks),source.replace(/^import .*?;$/gm,'').replace(/export /g,'')+';return{ProjectKnowledgeError,withProjectKnowledgeError};')(...Object.values(hooks));
 return{calls,updates,mod,render:()=>{index=0;return mod.ProjectKnowledgeError({...props,failed:errors.some(Boolean)})},cleanup:()=>cleanup?.()};
}
test('each real query error is visible, with no false empty-list success and normal/loading left unchanged',()=>{
 for(const errors of [[true,false,false],[false,true,false],[false,false,true]])for(const locale of ['en-US','zh-CN']){
  const f=fixture({errors,locale}),tree=f.render();assert.equal(tree.props.variant,'error');
  const text=JSON.stringify(tree);assert.match(text,/Something went wrong/);assert.match(text,/Try again/);
  assert.equal(f.calls.length,0);
 }
 assert.equal(fixture({errors:[false,false,false]}).render(),null);
});
test('retry invokes only the actual two refetch functions and exact scoped sync query, stays bounded while pending',async()=>{
 let release!:()=>void;const wait=new Promise<void>(r=>release=r),f=fixture({wait}),tree=f.render(),retry=tree.props.onCtaClick;
 const pending=retry();await retry();assert.equal(f.calls.length,3);assert.equal(f.render().props.ctaBusy,true);
 assert.deepEqual(f.calls[2],['syncs',{queryKey:['project_sync_list',{orgUuid:'org',projectUuid:'project',calculateSize:undefined}],exact:true,type:'active'},{cancelRefetch:false,throwOnError:true}]);
 assert.deepEqual(f.calls[0],['docs',{cancelRefetch:false}]);assert.deepEqual(f.calls[1],['files',{cancelRefetch:false}]);
 release();await pending;assert.equal(f.render().props.ctaBusy,false);assert.equal(f.render().props.variant,'error');
});
test('retry errors retain visible fixed warning without raw source errors or fake success',async()=>{
 const f=fixture({reject:true});await f.render().props.onCtaClick();assert.equal(f.render().props.variant,'error');assert.doesNotMatch(JSON.stringify(f.render()),/SECRET|success|complete list loaded/);assert.equal(f.updates.at(-1),false);
});
test('unmount retires pending retry state; no new retry from old handler',async()=>{
 let release!:()=>void;const wait=new Promise<void>(r=>release=r),f=fixture({wait}),retry=f.render().props.onCtaClick;
 const pending=retry();f.cleanup();const count=f.updates.length;release();await pending;assert.equal(f.updates.length,count);await retry();assert.equal(f.calls.length,3);
});
test('error wrapper preserves existing real entries as explicitly incomplete, keys account/org/project, and normal identity untouched',()=>{
 const f=fixture(),existing={rows:['real']};assert.equal(f.mod.withProjectKnowledgeError(false,0,props,existing),existing);
 const empty=f.mod.withProjectKnowledgeError(true,0,props,existing);assert.equal(empty.props.children[1],null);
 const nonempty=f.mod.withProjectKnowledgeError(true,1,props,existing);assert.equal(nonempty.props.children[1],existing);
 const key=nonempty.props.children[0].key;
 for(const changed of [{...props,projectUuid:'other'},{...props,organizationUuid:'other'},{...props,accountUuid:'other'}])assert.notEqual(f.mod.withProjectKnowledgeError(true,1,changed,existing).props.children[0].key,key);
});
function projectChunk(file: string) {
  const raw = fs.readFileSync(resolveOfficial18Root() + "/ion-dist/assets/v1/" + file, "utf8");
  const output = deriveOfficialUiHostProjectKnowledgeModule(file, raw);
  const tree = ts.createSourceFile(file, output, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  return tree;
}

function declaration(tree: ts.SourceFile, matches: (node: ts.VariableDeclaration) => boolean) {
  const search = (node: ts.Node): ts.VariableDeclaration | undefined =>
    ts.isVariableDeclaration(node) && matches(node) ? node : ts.forEachChild(node, search);
  const result = search(tree);
  assert.ok(result?.initializer);
  return result;
}

test("the project rail preserves the official retry and offline states and marks partial results", () => {
  const tree = projectChunk("c71dee58b-YJuZfrlt.js");
  const panel = declaration(tree, node => !!node.initializer && ts.isCallExpression(node.initializer)
    && node.initializer.expression.getText() === "__claudexKnowledgeError");
  const args = (panel.initializer as ts.CallExpression).arguments;
  const visible = (panel.parent as ts.VariableDeclarationList).declarations.find(node => node.name.getText() === "ke");
  assert.ok(visible?.initializer);
  const rail = new Function("__claudexKnowledgeError", "ee", "q", "se", "ce", "t", "V", "native",
    `const ke=${visible.initializer.getText()};
     return __claudexKnowledgeError(${args.slice(0, 3).map(arg => arg.getText()).join(",")},ke ? native : null);`);
  const native = { kind: "files" };
  const render = (state: object, count = 0) => rail(
    fixture().mod.withProjectKnowledgeError, state, count, "org", "owner", { uuid: "project" }, false, native,
  );
  assert.equal(render({}), null);
  assert.equal(render({ knowledgeReadFailed: true, knowledgeRetry: { onRetry() {} } }), native);
  assert.equal(render({ knowledgeRetry: { retrying: true } }), native);
  assert.equal(render({ knowledgeOffline: true }), native);
  const partial = render({ knowledgeReadFailed: true }, 1);
  assert.equal(partial.props.children[1], native);
  assert.deepEqual(partial.props.children[0].props, { ...props, failed: true });
  assert.equal(render({ knowledgeReadFailed: true }).props.children[1], null);
});

test("the original project form reuses its creation ID for retries and issues a new one for the next form", () => {
  const tree = projectChunk("c4a0274e5-CGjxsNm_.js");
  const init = declaration(tree, node => node.name.getText() === "st" && !!node.initializer
    && ts.isCallExpression(node.initializer) && node.initializer.arguments.some(ts.isArrowFunction));
  const make = (init.initializer as ts.CallExpression).arguments.find(ts.isArrowFunction);
  assert.ok(make);
  const request = declaration(tree, node => node.name.getText() === "n" && !!node.initializer
    && ts.isObjectLiteralExpression(node.initializer) && node.initializer.properties.some(field => field.name?.getText() === "subtype"));
  const open = new Function("ne", "O", "C", "D", "$e", "_", "j", "M",
    `const N=(${make.getText()})(); return () => (${request.initializer!.getText()});`);
  const form = () => open("Fixture", null, null, () => "", () => "", {}, "classic");
  const submit = form();
  const first = submit();
  assert.ok(first.client_creation_id);
  assert.equal(first.name, "Fixture");
  assert.equal(submit().client_creation_id, first.client_creation_id);
  assert.notEqual(form()().client_creation_id, first.client_creation_id);
});

test('one early query rejection cannot release busy while the other reads remain pending',async()=>{
 let release!:()=>void;const wait=new Promise<void>(r=>release=r),f=fixture({wait,earlyReject:true}),retry=f.render().props.onCtaClick;
 const pending=retry();await new Promise(r=>setImmediate(r));assert.equal(f.calls.length,3);assert.equal(f.render().props.ctaBusy,true);
 await retry();assert.equal(f.calls.length,3);release();await pending;assert.equal(f.render().props.ctaBusy,false);assert.equal(f.render().props.variant,'error');
});

test('error panel does not mount enabled duplicate query observers or auto-retry on a source error',()=>{
 // Hooks assert their real enabled argument is false. Repeated mounts cannot
 // call refetch; only the explicit click starts the controlled batch.
 for(let mount=0;mount<5;mount++){const f=fixture();assert.equal(f.render().props.variant,'error');assert.deepEqual(f.calls,[]);f.cleanup();}
 const f=fixture();assert.equal(f.mod.withProjectKnowledgeError(true,0,props,null).props.children[0].props.failed,true);
});
