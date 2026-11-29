import datetime as dt
from regional_observations import parse, UTC
# Synthetic regression fixtures modeled on public bulletin structures; never live data.
now=dt.datetime(2026,11,29,10,tzinfo=UTC)
marine="""FQIO25 FIMP 290100
SHIPPING BULLETIN FOR MET AREA VIII(S) MAURITIUS METEOROLOGICAL SERVICES ISSUED ON SUNDAY 29 NOVEMBER 2026 AT 0100 UTC.
PART 1: WARNING NIL.
PART 2: GENERAL SYNOPSIS OBSERVED ON SUNDAY 29 NOVEMBER 2026 AT 0000 UTC.
TROPICAL LOW 1010 HPA NEAR 13S 65E.
PART 3: AREA FORECAST TROPICAL LOW 990 HPA NEAR 15S 66E."""
mfr="""WTIO22 FMEE 290610
ISSUED BY METEO-FRANCE/TROPICAL CYCLONE CENTER/LA REUNION 29/11/2026 AT 0600 UTC.
WARNING NUMBER: 007/4
BEGINNING OF VALIDITY: SUNDAY 29/11/2026 AT 0600 UTC.
PHENOMENON: TROPICAL CYCLONE 4 (TEST) 970 HPA
POSITION: WITHIN 20 NM RADIUS OF POINT 14.5 S / 62.8 E (WORDS) AT 0600 UTC
MOVEMENT: SOUTH-SOUTH-EAST 10 KT
THREAT AREAS:
FORECAST POSITION AND INTENSITY: 12H"""
a=parse(marine,now)
assert len(a)==1 and a[0]['classification']=='TROPICAL LOW' and a[0]['lat']==-13 and a[0]['pressure']==1010
assert a[0]['observed_at'].endswith('00:00:00+00:00') and a[0]['issued_at'].endswith('01:00:00+00:00')
assert 'direction' not in a[0] and a[0]['system_number'] is None
assert parse(marine.replace('FIMP','XXXX'),now)==[]
assert parse(marine.replace('13S','99S'),now)==[]
assert parse(marine.replace('1010','2000'),now)==[]
assert parse(marine,now+dt.timedelta(hours=10))==[]
assert parse(marine,now-dt.timedelta(hours=11))==[]
assert parse(marine.replace('PART 2:','PART X:'),now)==[]
b=parse(mfr,now)
assert len(b)==1 and b[0]['classification']=='TROPICAL CYCLONE' and b[0]['system_number']==4 and b[0]['speed_kt']==10
assert parse(mfr.replace('4 (TEST)','5 (TEST)'),now)==[]
assert parse(mfr.replace('WORDS) AT 0600','WORDS) AT 0700'),now)==[]
assert parse(mfr.replace('PHENOMENON: TROPICAL CYCLONE','PHENOMENON: UNKNOWN'),now)==[]
assert len(parse(marine+' '+mfr,now))==2
assert len(parse(mfr+' '+mfr,now))==1
assert parse(mfr,now+dt.timedelta(days=1))==[]
print('PASS source attribution, observation/forecast separation, classification, coordinate/pressure limits, timestamp and duplicate guards')
