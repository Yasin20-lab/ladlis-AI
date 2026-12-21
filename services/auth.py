import os
import secrets
import time
from threading import Lock
from collections import defaultdict, deque
from flask import session, request, abort, current_app
from services.memory import db
from werkzeug.security import check_password_hash

hits = defaultdict(deque)
lock = Lock()


def active():
    token = session.get("private")
    if not token:
        return False
    now = time.time()
    with db() as conn:
        count = conn.execute(
            "update sessions set expires=? where token=? and expires>?",
            (now + current_app.permanent_session_lifetime.total_seconds(), token, now),
        ).rowcount
    if not count:
        session.clear()
    return bool(count)


def logout():
    with db() as conn:
        conn.execute(
            "delete from sessions where token=? or expires<=?",
            (session.get("private"), time.time()),
        )
    session.clear()


def guard(action):
    if request.headers.get("X-Teddy") != "1":
        abort(403)
    now = time.monotonic()
    with lock:
        bucket = hits[(request.remote_addr, action)]
        while bucket and bucket[0] < now - 60:
            bucket.popleft()
        if len(bucket) >= (6 if action == "login" else 30):
            abort(429)
        bucket.append(now)
    if action not in ("wake", "login") and not active():
        abort(401)


def login(password):
    if (
        not session.get("awake")
        or not os.getenv("TEDDY_HASH")
        or not check_password_hash(os.environ["TEDDY_HASH"], password)
    ):
        abort(401)
    logout()
    token = secrets.token_urlsafe(32)
    with db() as conn:
        conn.execute(
            "insert into sessions values (?,?)",
            (
                token,
                time.time() + current_app.permanent_session_lifetime.total_seconds(),
            ),
        )
    session["private"] = token
    session.permanent = True
