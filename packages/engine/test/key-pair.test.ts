import { describe, expect, test } from 'vitest';
import { keyFileText, mixesPqAndClassic } from '../src/keys/key-pair.ts';

/** A post-quantum public key, made with `age-keygen -pq`. */
const PQ =
	'age1pq1735f0thk9m8699awvggn433lwwp87ejxq3y3rr4fvsy8p3vn9xv47c29c97uv8eed0radk20mhckh8qtvkf3gtuunvkp85ve9c69sa9e9kcnhpwty77ru6cuva9kqs5f3r492wpdua4paagah7c2kcs5f8y6zvzua3ydxpuhadczrdj8ns0rjyge022rgzr9leuhfnd88nxgfjlzgevnrd5djs5srm4k0859p96964qpmzacmpx2ulk4hshjpgdtxwvxv5pt5x93txmuvcupxs66kg9k39p2l6g3u56cr03gnqw2sg2p2g3ku6czr5pmtm9n3vtvcklat2pp0vuva87n9clg9dxsvcsuqw3vfpdmxeymj2dzjhj3spyr94ptpncrrt7ps8t2vawel9wl9y332fwfhg2xsdzy2dy5wg9zeuss20qf587qd9n6stsuy6xal3p0kf7fxu8uqf8jkak7qp3nqgdquyjzqzqnshuywq429p98yp2fsl2r6juk39xke058z2zn9hql9cpt737zk0svdsju7ga2l8xdgacftzshe44g23ycrysd4ps79z6j2l2usu988073wqzk0ynyt6pypdcxp22rwmttu52dk7gj4g2cm9rm8f339xzlc970p2nwy3qfruphvfrnjv9d8s6xnpff9ug87w9xvav5yya7w6sqnjs73karkgyc9qr355khx4fhykczd0fg9zk3pd3v2emyf3wy5fa3u53jq524p2zapt033q96u9dwuygz6gjkhsmuqz20kfs3nx4j9jvkhv4tkvg58dhmqksvxpqxl6jfqwc9ndquxr49jvct9da5wut4kk8hec56g43ezjwvh9nl5fr50m6rdy44zdzw5q35k097sv4477pf9ygaylhapsl305vajh4qaccqhk97wke4ef3jrp2zyhr29qcvtamrtx68s5gere39lv3hj2quhxa4hpymjue7tsj2fln4ajhrdqkgftnlj39wsefphgznkqhg4qplqqeks9lecvdtk5ynfr8q99ge270pa3ztutpc092kjncr9wqmgt0aeqhpzvft9kgstxsnepylq5ufhwuntxcr6lsk2cq94m8ch0rr2xvj9258yvqvywjfhaufy72nkxw083dpll33f4uyp7gjwwqjyqjlcdw2p7gem6csp8y2rj33mg2yk3nvyn5hvsrqkj4xw9y6vjka7pmyp8g8vm9j5skx9pjzezfaj2npwv2g3esjx45k5kqn5fsavdgnf5s20675q4qc2tt7y5erddkd3p3uh9jfj05zg8e726n5c7jjwmpf72ajqwqv3gcznvgf2ksddzm2kz9p2j5mpqtzkclgtq3hraux92ncn7t43zxr5exugfek9amhrgf5kxfsgcmmgxfysqu0fadpdh6u8jx2f0l25j6q5xzpjk98njf6klu7q8jtpg252zkwja2unk5zjyhtxh0k2ajyjgzms9yxsqtckf2cqtpau9jggw6fn9wpgxsjz9yly9257a04wcwf49vvqwtqsrxkxcm4jfsdupafv4e892e9xynwh23gzsmzwy2wfyd83he3na83xwehk4cuews2qzgpcjrf9hn5yz5kzyv6ujkzhje25yxsyfq63fwk9gv7pvfyszkvy2rf3lh40vnrhgq3p29dvftenuz2wqdkylshrq8yj2gdy67qxl9pftmr82h39j0r7cs8rtr8pzd3f2l05fwmqe907yj6509cahytr2p39x8ta3gtd7gxvcnjf7xm875lsn742lxhtgcg4vc60m8tqq9ax7jutj0nudpkth294nmetvaf89tg4ryc8ap7vear6xsj327qk2yw2zg0dx30tpacm6cuygz6wqxw0sls3a32me25nca69ul65phk7pcf670dqukmkmrelt8dg60nrk6ddskm8svg9x3e';

const X25519 = 'age1trrcegp66396tjyxvck3ve27mm8c7mclxdly6n6zqgh2lcylms5s2e66zg';

// Public keys the app can't create but accepts and encrypts to, made with the
// libraries typage uses: p256tag is classic, mlkem768p256tag post-quantum.
const P256_TAG = 'age1tag1qd2dakxt5sn9f8x2ah70cxhrewhjfxpzx0csul479vunwnj0d6lx54p6hwf';

const PQ_TAG =
	'age1tagpq13eg454zqredgzz2wc5xjzhxqkpg6um6f0c06kmgcv297vuwtgksp9pjxc700vgc6sywdpcqj9esqdraypkxz0twneg8a2cgalzkqdnd2yjdazgk2jw9sf9uk3hf43v7n9djgqyx2xz6zxkzve8ukalsewnluyk745txxszqh5252wzyvttfqwpwvmdw6ndk0g6z8mxnefy5pvtt6xzukw4z7ury9fwqnk98t9v79kgjaenrr52mfjwjmq0vhjnuq5j3xt72lh7gz5dv92e2x57akaj6l8nx2lkj88zw8z9adhyjpqpaur2t0ey467rtpn6d3gfq6vu3xv9e6w8nylkvc89e95fe9jqqvpsaq832uk2pyfdm8k8qn7kvs92aj3uq3nxygx2hhzjrjvsmvmxzpflqg7v05c9vhxjwjjnxj454qwzrnyncfh9g65ypsutyq02e8hg4hcl8vzq9djjklh93ljguscycxfp53qxchzds2uam26ktzj3qk3zy809wzfjpfd2d4cenlw8et3ewst24j8t4lmxs6jf5urwg5qkef0aurkfxtug657fpxnrps492scau7rfe6rqjuuvgctlfux6qpcqsv5a92w7hvrs48vcz3hkhfrs23zgyck4pj3vcspyr24zd4hcxgdswjxnxyhx5ynaft9t5xw2g5ff9ucaw2p26m76u5fnj3dqvcycderw00lq5423cfj2v42fcg2zwwxdt0s3qt03ghflu829gtttm09qj3wjrexk933uwrzy235jhncufje96gvejzlvzcsqcpn0zway0zgt9ajzk9hmz30lgg5hg0sx8n659cqt6stt55ffdqxwqfxyufxpk004cg0r068ky9nz8ttsj8nf27nf2kxkdeshzmqe9dzjpwnckya44953j4razwhrxsvsmzhw2q65pmgavqzqtfwmnsg6u0djncyh4hwyhgjp4nqywpynp0yqcg50g9qwx4cw6jxd2wjenm7zfqjv2jhngcerdnr29anweyagajpmsrmqwgzl23ygcv6vsu72vs23qvcn8vn87aed837cutr6dd4ft9k7ujvsp25rn0xs9svgekghyxfpwvvtzjklv0mq8l7e52lunqkv9hykysjwyegq44kk7d4dz3kcyghsmgzlsw27jw2f2msg3xu7dttkzu0g0gw7a0kjw98mfgyj0ctt3zcvvu5a2anjw2nu6q5l3jdq7kj4mn0fgkyu4kf492xr4cxqgcfj7ayd9ty5n9gy3rp7utygxwdyjgt3jxvfer4n4r7nmewl2vknuwyzlr2xclu5wp0ggrfp5vnjgkt8ph5pw9wsgknjlks8s43r54q7px45qp404t60wt9a5ck48lq5ahnwde4xe92vygkp65pjl2usqlrkz5htnk3gl3zmet2qmnpp0zx2a6mwcndw59dlhhkfk24p6v87jqjqakld5tj99akgfzdzu9d5eqghgzkeum0l6ntf6tg3qj7nps0tdcx345j9drx9v9lv98gly7r9rgfu0f2dulpnzw2y4t509905ejflzr39g609ffuyh90waqf6mmytncrh56g6kkq5puzs27tgjfyrg50pr9ryffffudhv4cvvy2j6zqxxudht7qzy6e8vn4sjykx9fu4gtjcgql2v3rdk42yh9tt0dkhuf5w3dew69snqjel4xfwme5sh30f0cgp9apkcd2zqcvdswzpy36t83jqgtjuep8ndu8nwwksghchx4cguy9sgftapg42cltcpzj4fdd668u36v8q2w2x736r8svscqxl2tup74ldfsv27cuvvwhvze6nwzee0eyfr8ay680ajqhlauk2py8qcdvfg8dzafp2z43zu5s63dq4ygy8yrfdgmxln7qvn93hu3h8yjtrfnmd92fzal9v8p9wq2dk5najqyq7kfzu4hq6t3hw33qu25krdpm3afj7wsn0d3hm7yy56addkrvmdc48agq5';

/** A classic X25519 key whose bech32 data happens to start with "tag" (about 1 in 32,768). */
const X25519_STARTING_AGE1TAG = 'age1tag7jv7ulauxgtgqwdl98js359gsr999vnnu2rh20c3wazngffwsdccs44';

describe('mixesPqAndClassic', () => {
	test.each([
		['post-quantum and X25519', [PQ, X25519]],
		['post-quantum and P-256 tag', [PQ, P256_TAG]],
		['post-quantum tag and X25519', [PQ_TAG, X25519]],
		['post-quantum tag and P-256 tag', [PQ_TAG, P256_TAG]],
		['post-quantum and an X25519 key that starts with age1tag', [PQ, X25519_STARTING_AGE1TAG]]
	])('warns about mixing post-quantum and classic public keys: %s', (_, publicKeys) => {
		expect(mixesPqAndClassic(publicKeys)).toBe(true);
	});

	test.each([
		['no public keys', []],
		['one post-quantum key', [PQ]],
		['post-quantum and post-quantum tag', [PQ, PQ_TAG]],
		['X25519 and P-256 tag', [X25519, P256_TAG]],
		['an X25519 key that starts with age1tag', [X25519_STARTING_AGE1TAG]]
	])('doesn’t warn when every public key is the same kind: %s', (_, publicKeys) => {
		expect(mixesPqAndClassic(publicKeys)).toBe(false);
	});
});

describe('keyFileText', () => {
	test('a key file is in the age-keygen format, created to the second', () => {
		const pair = { type: 'x25519' as const, publicKey: X25519, privateKey: 'AGE-SECRET-KEY-1ABC' };

		expect(keyFileText(pair, new Date('2026-10-29T12:00:00.123Z'))).toBe(
			`# created: 2026-10-29T12:00:00Z\n# public key: ${X25519}\nAGE-SECRET-KEY-1ABC\n`
		);
	});
});
