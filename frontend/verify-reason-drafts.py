"""Playwright: mất phiên thật, bản nháp và ma trận ba theme × hai chế độ hệ điều hành."""
from pathlib import Path
from urllib.parse import urlparse
import json,sys,subprocess,re
from playwright.sync_api import sync_playwright

cfg=json.load(sys.stdin);out=Path(cfg['output']);checks=[];themes=[];errors=[];requests=[];console_messages=[]
route=f'/#/datasets/{cfg["dataset_id"]}/batches/{cfg["batch_id"]}?tab=results&run_id={cfg["run_id"]}'
key=f'quality-handling-draft:v1:{cfg["user_id"]}:{cfg["dataset_id"]}:{cfg["run_id"]}:{cfg["violation_id"]}'
endpoint=f'/api/datasets/{cfg["dataset_id"]}/runs/{cfg["run_id"]}/violations/{cfg["violation_id"]}/handling/status'


def revoke(context):
    token=next(c['value'] for c in context.cookies() if c['name']=='datalens_session')
    result=subprocess.run([cfg['backend_python'],cfg['runner'],'--revoke-token'],input=token,capture_output=True,text=True,encoding='utf-8')
    assert result.returncode==0,'Không thu hồi được đúng session thử'


with sync_playwright() as p:
    browser=p.chromium.launch(headless=True)
    def open_page(token,width=1366,os_mode='light'):
        context=browser.new_context(viewport={'width':width,'height':768},color_scheme=os_mode)
        context.add_cookies([dict(name='datalens_session',value=token,domain=urlparse(cfg['origin']).hostname,path='/api',httpOnly=True,sameSite='Lax')])
        page=context.new_page();page.on('pageerror',lambda error:errors.append(str(error)))
        page.on('console',lambda m:console_messages.append(dict(type=m.type,text=m.text)) if m.type in ['warning','error'] and '401 (Unauthorized)' not in m.text else None)
        page.on('response',lambda r:requests.append(dict(method=r.request.method,status=r.status,url=r.url)) if r.request.method=='PATCH' else None)
        page.goto(cfg['origin']+route,wait_until='networkidle')
        page.get_by_role('heading',name='Các lỗi cần kiểm tra lại',exact=True).wait_for()
        return context,page
    def cell(page):return page.locator(f'[data-handling-violation="{cfg["violation_id"]}"]')
    def stored(page):return page.evaluate('(key)=>sessionStorage.getItem(key)',key)
    def cancel(page,dialog):
        dialog.get_by_role('button',name='Hủy',exact=True).click()
        confirm=page.get_by_role('dialog',name='Đóng biểu mẫu khi chưa lưu?',exact=True)
        confirm.get_by_role('button',name='Bỏ thay đổi và đóng',exact=True).click()
        assert not dialog.count();assert stored(page) is None

    for index,action in enumerate(['RESOLVED','IN_PROGRESS']):
        context,page=open_page(cfg['tokens'][index],768 if index else 1366)
        title='Đóng lỗi sau xác minh' if action=='RESOLVED' else 'Trả lại xử lý'
        label='Đóng lỗi' if action=='RESOLVED' else 'Trả lại xử lý'
        submit='Xác nhận đóng lỗi' if action=='RESOLVED' else 'Trả về đang xử lý'
        cell(page).get_by_role('button',name=label,exact=True).click()
        dialog=page.get_by_role('dialog',name=title,exact=True)
        note='  Bằng chứng đối chiếu\nChi nhánh xác nhận thông tin cần '+('đóng lỗi.' if index==0 else 'bổ sung.')+'  '
        dialog.get_by_role('textbox').fill(note);assert json.loads(stored(page))==dict(action=action,note=note)
        page.screenshot(path=str(out/f'draft-before-expiry-{action}.png'),full_page=True)
        # Chỉ thu hồi session của context thử; không thu hồi các phiên QA đang thao tác.
        revoke(context);dialog.get_by_role('button',name=submit,exact=True).click()
        page.get_by_role('heading',name='Chào mừng trở lại',exact=True).wait_for()
        assert json.loads(stored(page))['note']==note
        page.get_by_label('Tên đăng nhập',exact=True).fill(cfg['username']);page.get_by_label('Mật khẩu',exact=True).fill(cfg['password'])
        page.get_by_role('button',name='Đăng nhập',exact=True).click()
        dialog.wait_for();assert dialog.get_by_role('textbox').input_value()==note
        dialog.get_by_text('Đã khôi phục bản nháp của lỗi này. Nội dung chưa được gửi.',exact=True).wait_for()
        page.screenshot(path=str(out/f'draft-after-login-{action}.png'),full_page=True)
        # Hủy xác nhận giữ nguyên cả nội dung và sessionStorage.
        dialog.get_by_role('button',name='Hủy',exact=True).click()
        page.get_by_role('dialog',name='Đóng biểu mẫu khi chưa lưu?',exact=True).get_by_role('button',name='Tiếp tục chỉnh sửa',exact=True).click()
        assert dialog.get_by_role('textbox').input_value()==note and json.loads(stored(page))['note']==note
        cancel(page,dialog)
        cell(page).get_by_role('button',name=label,exact=True).click();assert dialog.get_by_role('textbox').input_value()==''
        dialog.get_by_role('textbox').fill('Bản nháp kiểm tra nhánh lưu thành công, không sửa dữ liệu QA.')
        # Chỉ giả lập nhánh thành công để không đóng/trả lỗi QA đang nghiệm thu.
        page.route('**'+endpoint,lambda route:route.fulfill(status=200,content_type='application/json',body='{"status":"'+action+'"}'))
        dialog.get_by_role('button',name=submit,exact=True).click();dialog.wait_for(state='detached');assert stored(page) is None
        page.unroute('**'+endpoint)
        revoke(context);context.close()
        checks.append(action+': actual401 → login → exact draft restored; Cancel confirmation keeps; discard clears; mocked200 clears')

    labels={'light':'Giao diện sáng rõ','dark':'Giao diện nền tối','system':'Tự động theo thiết bị'}
    for os_mode in ['light','dark']:
        for width in [1366,768]:
            for preference in ['light','dark','system']:
                context,page=open_page(cfg['tokens'][2],width,os_mode)
                trigger=page.get_by_role('button',name=re.compile('^Giao diện'))
                trigger.focus();page.keyboard.press('Enter')
                option=page.get_by_role('menuitemradio',name=labels[preference],exact=True);option.focus();page.keyboard.press('Enter')
                expected=os_mode if preference=='system' else preference
                page.wait_for_function('([pref,theme])=>document.documentElement.dataset.themePreference===pref&&document.documentElement.dataset.theme===theme',arg=[preference,expected])
                assert trigger.get_attribute('aria-expanded')=='false'
                assert trigger.evaluate('(el)=>el===document.activeElement')
                assert page.evaluate("localStorage.getItem('dataguard-theme')")==preference
                page.reload(wait_until='networkidle')
                page.get_by_role('heading',name='Các lỗi cần kiểm tra lại',exact=True).wait_for()
                assert page.locator('html').get_attribute('data-theme')==expected
                cell(page).get_by_role('button',name='Đóng lỗi',exact=True).click()
                dialog=page.get_by_role('dialog',name='Đóng lỗi sau xác minh',exact=True)
                assert dialog.get_by_role('textbox').is_visible()
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                assert page.evaluate('document.documentElement.style.colorScheme')==expected
                colors=page.evaluate("""()=>Object.fromEntries(['.workspace-main','.dialog','.dialog textarea'].map(s=>{let c=getComputedStyle(document.querySelector(s));return [s,{background:c.backgroundColor,color:c.color}]}))""")
                for selector,palette in colors.items():
                    def luminance(color):
                        channels=[int(v)/255 for v in re.findall(r'\d+',color)[:3]]
                        channels=[v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in channels]
                        return sum(a*b for a,b in zip(channels,[.2126,.7152,.0722]))
                    bg,fg=luminance(palette['background']),luminance(palette['color'])
                    assert bg<.1 if expected=='dark' else bg>.75,(selector,expected,palette)
                    assert (max(bg,fg)+.05)/(min(bg,fg)+.05)>=4.5,(selector,palette)
                page.screenshot(path=str(out/f'NT07-os-{os_mode}-{preference}-{width}.png'),full_page=True)
                dialog.get_by_role('button',name='Hủy',exact=True).click();dialog.wait_for(state='detached')
                # Hệ thống đổi màu trực tiếp khi OS đổi, không cần reload.
                if preference=='system':
                    next_mode='dark' if os_mode=='light' else 'light';page.emulate_media(color_scheme=next_mode)
                    page.wait_for_function('(theme)=>document.documentElement.dataset.theme===theme',arg=next_mode)
                themes.append(dict(os=os_mode,width=width,preference=preference,resolved=expected,keyboard=True,reload=True,colors=colors))
                context.close()
    assert not errors,errors
    assert not console_messages,console_messages
    assert len([r for r in requests if r['status']==401])==2
    (out/'verification.json').write_text(json.dumps(dict(draft_checks=checks,themes=themes,page_errors=errors,unexpected_console=console_messages,patch_requests=requests,success_branch_mocked=True),ensure_ascii=False,indent=2),encoding='utf-8')
    browser.close()
print(json.dumps(dict(draft_cases=len(checks),theme_cases=len(themes),screenshots=len(list(out.glob('*.png')))),ensure_ascii=False))
