"""Offline fixtures: exercise interruption, reuse, integrity and expiry without network."""
import datetime as dt, io, json, pathlib, tempfile, unittest
from unittest.mock import patch
from PIL import Image, ImageDraw
import tracker_media as tm

NOW=dt.datetime(2026,11,29,11,tzinfo=dt.timezone.utc)
TIMES=[NOW-dt.timedelta(hours=h) for h in (4,3,2)]
def png(stamp):
    im=Image.new('RGB',tm.SIZE,(20,20,20))
    ImageDraw.Draw(im).rectangle((0,0,900,1140),fill=(100+stamp.hour,)*3)
    buf=io.BytesIO();im.save(buf,'PNG');return buf.getvalue()

class Interrupted(BaseException):pass

class Recovery(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.out=pathlib.Path(self.temp.name)
    def tearDown(self):self.temp.cleanup()
    def build(self,fetch):
        with patch.object(tm,'capabilities',return_value=({'EPSG:4326'},'times',(-180,180,-90,90))),patch.object(tm,'advertised_times',return_value=TIMES):
            return tm.build(self.out,NOW,fetch,coast=False)
    def test_interruption_checkpoint_reuse_and_expiry(self):
        calls=[]
        def fetch(params,limit):
            if params['request']=='GetCapabilities':return b'fixture'
            calls.append(params['time'])
            if len(calls)==2:raise Interrupted()
            return png(TIMES[-1])
        with self.assertRaises(Interrupted):self.build(fetch)
        result=tm.finalize(self.out,NOW)
        self.assertEqual(result['status'],'ok')
        self.assertEqual(result['generation_state'],'partial')
        self.assertEqual(len(result['frames']),1)
        self.assertEqual(result['frames'][0]['captured_at'],TIMES[-1].isoformat())
        self.assertEqual(calls[0],TIMES[-1].strftime('%Y-%m-%dT%H:%M:%SZ'))
        def failed(params,limit):raise OSError('offline fixture')
        recovered=self.build(failed)
        self.assertEqual(recovered['frames'][0]['captured_at'],TIMES[-1].isoformat())
        self.assertEqual(tm.finalize(self.out,NOW+dt.timedelta(hours=25))['frames'],[])
    def test_raw_survives_enhancement_interrupt(self):
        def fetch(params,limit):return b'fixture' if params['request']=='GetCapabilities' else png(TIMES[-1])
        with patch.object(tm,'enhance',side_effect=Interrupted()):
            with self.assertRaises(Interrupted):self.build(fetch)
        result=tm.finalize(self.out,NOW)
        self.assertEqual(len(result['frames']),1)
        self.assertIsNone(result['frames'][0]['enhanced'])
    def test_corrupt_raster_not_reused(self):
        def fetch(params,limit):
            if params['request']=='GetCapabilities':return b'fixture'
            return png(dt.datetime.fromisoformat(params['time'].replace('Z','+00:00')))
        result=self.build(fetch)
        self.assertEqual(len(result['frames']),3)
        frame=result['frames'][-1]
        (self.out/pathlib.Path(frame['raw']).name).write_bytes(b'corrupt')
        self.assertEqual(len(tm.finalize(self.out,NOW)['frames']),2)
    def test_wrong_projection_and_missing_manifest(self):
        self.assertEqual(tm.finalize(self.out,NOW)['status'],'unavailable')
        (self.out/'manifest.json').write_text(json.dumps({'schema':2,'source':tm.BASE,'layer':tm.LAYER,'crs':'EPSG:4326','bounds':[0,1,2,3],'frames':[]}))
        self.assertEqual(tm.finalize(self.out,NOW)['frames'],[])

if __name__=='__main__':unittest.main()
