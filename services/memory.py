import sqlite3
import re
from flask import g, current_app


def db():
    if "db" not in g:
        g.db = sqlite3.connect(current_app.config["DATABASE"])
        g.db.execute("pragma secure_delete=ON")
    return g.db


def init():
    db().executescript("""
    create table if not exists turns(id integer primary key autoincrement, room text, q text,a text);
    create table if not exists notes(id integer primary key autoincrement, note text unique);
    create table if not exists prefs(enabled integer);
    create table if not exists revision(id integer primary key, version integer);
    create table if not exists sessions(token text primary key, expires real not null);
    insert or ignore into revision values(1,0);
    insert into prefs select 0 where not exists(select 1 from prefs);
    """)


def enabled():
    return bool(db().execute("select enabled from prefs").fetchone()[0])


def revision():
    return db().execute("select version from revision").fetchone()[0]


TOPICS = {
    "colour": "color colour colours colors rong rang রং রঙ रंग",
    "birthday": "birthday birthdays jonmodin janmadin জন্মদিন जन्मदिन",
    "flower": "flower flowers phool ful ফুল फूल",
    "food": "food foods eat snacks khaoa khabar খাবার खाना",
    "music": "music song songs gaan গান गाना",
    "books": "book books reading boi বই किताब",
    "animal": "pet pets animal animals পোষা पालतू",
}
VOCAB = {word: topic for topic, aliases in TOPICS.items() for word in aliases.split()}
COMMON = set(
    "an a the i you we your you’re my our for of me is am was like likes loves love to in what are and it do does how why so her she can favorite favourite sanjida amar ami ki tumi tomar priyo আমি আমার কি কী তুমি তোমার প্রিয় मेरा है क्या मैं पसंद".split()
)


def terms(text):
    words = re.split(r'[\s.,।?!:;“”"()\-]+', text.casefold())
    return {
        VOCAB.get(word, word) for word in words if len(word) > 1 and word not in COMMON
    }


def relevant(message):
    words = terms(message)

    def score(note):
        return 3 * len(words.intersection(terms(note))) + bool(
            re.search(
                "nickname|call me|called |language|prefers to|addressed as|ডাক|ভাষা|बुला|भाषा",
                note,
                re.I,
            )
        )

    from heapq import nlargest

    ranked = (
        (score(n), n)
        for (n,) in db().execute("select note from notes order by id desc")
    )
    return [n for rank, n in nlargest(5, ranked, key=lambda pair: pair[0]) if rank]


def history(room, limit=100):
    return (
        db()
        .execute(
            "select q,a from turns where room=? order by id desc limit ?", (room, limit)
        )
        .fetchall()[::-1]
    )
