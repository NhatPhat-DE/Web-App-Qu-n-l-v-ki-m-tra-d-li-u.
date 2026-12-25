"""Canonical reporting periods; equivalent display labels are rejected explicitly."""
import re
from datetime import date

PERIOD_MESSAGE = 'Kỳ báo cáo bắt buộc theo YYYY-MM, YYYY-Www (tuần ISO) hoặc YYYY-Qq; không nhận nhãn tự do.'


def canonical_period(value):
    if not isinstance(value, str):
        raise ValueError(PERIOD_MESSAGE)
    value = value.strip()
    match = re.fullmatch(r'([1-9][0-9]{3})-(?:(0[1-9]|1[0-2])|W(0[1-9]|[1-4][0-9]|5[0-3])|Q([1-4]))', value)
    if not match:
        raise ValueError(PERIOD_MESSAGE)
    if match[3]:
        try:
            date.fromisocalendar(int(match[1]), int(match[3]), 1)
        except ValueError:
            raise ValueError('Tuần ISO không tồn tại trong năm báo cáo đã chọn.') from None
    return value


def period_description(value):
    if '-W' in value:
        year, week = value.split('-W')
        return f'tuần {int(week)}/{year}'
    if '-Q' in value:
        year, quarter = value.split('-Q')
        return f'quý {quarter}/{year}'
    year, month = value.split('-')
    return f'tháng {int(month)}/{year}'


def period_bounds(value):
    """Inclusive Gregorian dates for a canonical month, ISO week or quarter."""
    import calendar
    from datetime import timedelta
    value=canonical_period(value)
    year=int(value[:4])
    try:
        if '-W' in value:
            start=date.fromisocalendar(year,int(value[6:]),1)
            return start,start+timedelta(days=6)
        if '-Q' in value:
            first=(int(value[-1])-1)*3+1;last=first+2
        else:first=last=int(value[5:])
        return date(year,first,1),date(year,last,calendar.monthrange(year,last)[1])
    except (ValueError,OverflowError):
        raise ValueError('Kỳ báo cáo vượt phạm vi ngày Gregorian được hỗ trợ.') from None
