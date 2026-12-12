import asyncio
import importlib.util
import pathlib
import sys
import unittest
from unittest.mock import patch
import io

root=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/"scripts"))
spec=importlib.util.spec_from_file_location("observe",root/"scripts"/"tiktok-live-observe.py")
observe=importlib.util.module_from_spec(spec)
spec.loader.exec_module(observe)

class AccountError(Exception): pass
class Fake:
    def __init__(self, unique_id, answers, calls):
        self.unique_id=unique_id
        self.answers=answers
        self.calls=calls
        self.web=self
    async def is_live(self):
        self.calls.append(self.unique_id)
        v=self.answers[self.unique_id]
        if isinstance(v,Exception): raise v
        return v
    async def fetch_room_id_from_api(self,login): return 1234567890123456789
    async def fetch_room_info(self,room_id): return {"title":"Fixture","create_time":1700000000}
    async def close(self): pass

class TestObserve(unittest.TestCase):
    def run_fixture(self, answers, calls):
        with patch("sys.stderr",io.StringIO()):
            return asyncio.run(observe.collect(list(answers),lambda unique_id: Fake(unique_id[1:],answers,calls),(AccountError,),0))
    def test_single_unknown_preserves_other_results(self):
        calls=[]
        rows=self.run_fixture({"a":True,"b":AccountError(),"c":False},calls)
        self.assertEqual([r["status"] for r in rows],["live","unknown","offline"])
        self.assertEqual(rows[0]["roomId"],"1234567890123456789")
        self.assertEqual(calls,["a","b","c"])
    def test_systemic_error_aborts_without_retry(self):
        calls=[]
        with self.assertRaises(TimeoutError):
            self.run_fixture({"a":True,"b":TimeoutError(),"c":False},calls)
        self.assertEqual(calls,["a","b"])
    def test_repeated_unknowns_abort(self):
        calls=[]
        with self.assertRaises(AccountError):
            self.run_fixture({"a":AccountError(),"b":AccountError(),"c":AccountError(),"d":False},calls)
        self.assertEqual(calls,["a","b","c"])
    def test_all_unknown_fails(self):
        with self.assertRaises(ValueError):
            self.run_fixture({"a":AccountError()},[])
if __name__=="__main__": unittest.main()
