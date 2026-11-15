"""UI-6: browser QA; cấu hình và cookie chỉ truyền riêng qua stdin."""
from pathlib import Path
import json,sys,re
from playwright.sync_api import sync_playwright

cfg=json.load(sys.stdin);out=Path(cfg['output']);out.mkdir(parents=True,exist_ok=True)
checks=[];errors=[]
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True)
    for width in ([1366,768] if cfg['mode']!='behavior' else []):
        context=browser.new_context(viewport={'width':width,'height':768})
        context.add_cookies([dict(name='datalens_session',value=cfg['owner_token'],domain='localhost',path='/api',httpOnly=True,sameSite='Lax')])
        page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(cfg['origin']+'/#/datasets/5/batches/8?tab=results&run_id=11',wait_until='networkidle')
        page.get_by_role('heading',name='Các lỗi cần kiểm tra lại',exact=True).wait_for()
        buttons=page.get_by_role('button',name='Nhận xử lý',exact=True)
        buttons.first.wait_for();assert buttons.count()>0
        assert all(button.is_disabled()==(cfg['mode']=='after') for button in buttons.all())
        if cfg['mode']=='after':page.get_by_text('Bạn chỉ được nhận lỗi, báo đã sửa và nộp phiên bản cho bộ dữ liệu được giao cho mình làm Owner.',exact=True).wait_for()
        page.screenshot(path=str(out/f'{cfg["mode"]}-owner-B-results-{width}.png'),full_page=True)
        page.get_by_role('link',name='Phiên bản',exact=True).click()
        upload=page.get_by_role('button',name='Tải bản đã sửa',exact=True);upload.wait_for()
        assert upload.is_disabled()==(cfg['mode']=='after')
        page.screenshot(path=str(out/f'{cfg["mode"]}-owner-B-intake-{width}.png'),full_page=True)
        if cfg['mode']=='after':
            page.goto(cfg['origin']+'/#/datasets/4/batches/7?tab=intake',wait_until='networkidle')
            own=page.get_by_role('button',name='Tải bản đã sửa',exact=True);own.wait_for();assert own.is_enabled()
        checks.append(f'{width}: Owner xem B, nút nhận/nộp bản sửa '+('khóa' if cfg['mode']=='after' else 'còn mở'))
        context.close()
    if cfg['mode']!='before':
        context=browser.new_context(viewport={'width':1366,'height':768})
        context.add_cookies([dict(name='datalens_session',value=cfg['steward_token'],domain='localhost',path='/api',httpOnly=True,sameSite='Lax')])
        page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
        if cfg['mode']=='after':
            ds,batch=cfg['dataset_id'],cfg['nt08_batch_id']
            url=f'{cfg["origin"]}/api/datasets/{ds}/batches/{batch}/versions/import'
            page.goto(cfg['origin']+f'/#/datasets/{ds}/batches/{batch}?tab=intake',wait_until='networkidle')
            page.get_by_role('button',name='Tải CSV đầu tiên',exact=True).click()
            page.locator('input[type=file]').set_input_files(dict(name='tiep-nhan-khach-hang-v1.csv',mimeType='text/csv',buffer=cfg['raw_csv'].encode('utf-8')))
            def lost_ack(route):
                response=route.fetch();assert response.status==201;route.abort('failed')
            page.route(url,lost_ack)
            page.get_by_role('button',name='Xác nhận lưu phiên bản',exact=True).click()
            page.get_by_text('Chưa xác nhận được kết quả lưu — không gửi lại ngay.',exact=True).wait_for()
            page.unroute(url);page.reload(wait_until='networkidle')
            page.get_by_role('button',name='Tải bản đã sửa',exact=True).click()
            page.get_by_role('button',name='Kiểm tra phiên bản đã lưu',exact=True).click()
            page.get_by_role('button',name='Dùng phiên bản v1 đã lưu',exact=True).click()
            recovered=page.get_by_role('dialog',name='Phiên bản v1 đã sẵn sàng',exact=True)
            recovered.get_by_text('Phiên bản v1 đã lưu gồm 6 bản ghi. Chọn bước tiếp theo.',exact=True).wait_for()
            recovered.get_by_role('heading',name='Đã lưu phiên bản v1',exact=True).wait_for()
            assert '6 bản ghi đã sẵn sàng.' in recovered.inner_text()
            assert 'v2' not in recovered.inner_text() and '— bản ghi' not in recovered.inner_text()
            page.screenshot(path=str(out/'after-NT08-v1-six-records.png'),full_page=True)
            recovered.get_by_role('button',name='Đóng',exact=True).click()
            result=page.evaluate('async url=>await fetch(url).then(r=>r.json())',f'/api/datasets/{ds}/batches/{batch}')
            assert result['version_count']==1 and result['versions'][0]['version_number']==1 and result['versions'][0]['row_count']==6
            checks.append('NT08: commit thật mất phản hồi, reload không preview; khôi phục v1/6 bản ghi; chỉ1 phiên bản')
        # Hành vi điều hướng thật, không tìm chuỗi mã nguồn.
        page.goto(cfg['origin']+'/#/datasets',wait_until='networkidle')
        page.get_by_role('button',name='Tạo bộ dữ liệu',exact=True).click()
        form=page.get_by_role('dialog',name='Tạo bộ dữ liệu',exact=True)
        form.get_by_label('Tên bộ dữ liệu').fill('Đối chiếu biểu mẫu nghiệm thu điều hướng')
        page.evaluate("location.hash='#/dashboard'")
        leave=page.get_by_role('dialog',name='Rời trang khi chưa lưu?',exact=True)
        leave.get_by_role('button',name='Tiếp tục chỉnh sửa',exact=True).click()
        assert form.get_by_label('Tên bộ dữ liệu').input_value()=='Đối chiếu biểu mẫu nghiệm thu điều hướng'
        assert page.url.endswith('#/datasets')
        page.evaluate("location.hash='#/dashboard'")
        leave.get_by_role('button',name='Bỏ thay đổi và rời trang',exact=True).click()
        page.get_by_role('heading',name='Tổng quan',exact=True).wait_for();assert form.count()==0
        page.goto(cfg['origin']+'/#/datasets',wait_until='networkidle')
        page.get_by_role('button',name='Tạo bộ dữ liệu',exact=True).click()
        form.get_by_label('Tên bộ dữ liệu').fill('Đối chiếu nội dung trước đăng xuất')
        page.evaluate("sessionStorage.setItem('quality-handling-draft:v1:2:4:10:15',JSON.stringify({action:'RESOLVED',note:'Bằng chứng chưa gửi'}));sessionStorage.setItem('quality-handling-draft:v1:2:active','quality-handling-draft:v1:2:4:10:15');sessionStorage.setItem('ui6-keep','giữ nguyên')")
        page.evaluate('document.querySelector(\'button[aria-label="Đăng xuất"]\').click()')
        leave.get_by_role('button',name='Tiếp tục chỉnh sửa',exact=True).click()
        assert form.get_by_label('Tên bộ dữ liệu').input_value()=='Đối chiếu nội dung trước đăng xuất'
        assert page.evaluate("sessionStorage.getItem('quality-handling-draft:v1:2:4:10:15')")
        page.screenshot(path=str(out/(cfg['mode']+'-navigation-cancel.png')),full_page=True)
        page.evaluate('document.querySelector(\'button[aria-label="Đăng xuất"]\').click()')
        leave.get_by_role('button',name='Bỏ thay đổi và rời trang',exact=True).click()
        page.get_by_role('heading',name='Chào mừng trở lại',exact=True).wait_for()
        assert page.evaluate("Object.keys(sessionStorage).filter(k=>k.startsWith('quality-handling-draft:')).length")==0
        assert page.evaluate("sessionStorage.getItem('ui6-keep')")=='giữ nguyên'
        page.screenshot(path=str(out/(cfg['mode']+'-logout-cleared.png')),full_page=True)
        checks.append('Điều hướng/đăng xuất: Cancel giữ URL, form, nháp; Accept điều hướng/đăng xuất; chỉ xóa nháp sau logout thành công')
        context.close()
    assert not errors,errors
    (out/(cfg['mode']+'-verification.json')).write_text(json.dumps(dict(checks=checks,page_errors=errors),ensure_ascii=False,indent=2),encoding='utf-8')
    browser.close()
print(json.dumps(dict(checks=len(checks),mode=cfg['mode'])))
