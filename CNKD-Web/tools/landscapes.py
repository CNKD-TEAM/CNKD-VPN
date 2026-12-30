"""Bake the adapted photo layers. Pillow, NumPy. Inputs and credits in LANDSCAPES.md."""
from pathlib import Path
import argparse
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

parser = argparse.ArgumentParser()
parser.add_argument('photos', type=Path, help='Folder of the four 1920px source photos')
parser.add_argument('--out', type=Path, default=Path(__file__).resolve().parents[1]/'src'/'media')
args = parser.parse_args()
args.out.mkdir(exist_ok=True, parents=True)
size = (1200, 510)
w, h = size


def source(number):
    return Image.open(args.photos / f'full{number}.jpg').convert('RGB')


def clip(v):
    return np.clip(v, 0, 1)


def mix(a, b, t):
    if isinstance(a, str):
        a = color(a)
    if isinstance(b, str):
        b = color(b)
    return a + (b - a) * clip(t)


def color(s):
    return np.array(list(bytes.fromhex(s)), dtype=np.float32)/255


def blur(v, radius):
    im = Image.fromarray(np.uint8(255*clip(v[..., 0])))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(radius)), dtype=np.float32)[..., None]/255


def frame(im, coords):
    global X, Y, sx, sy, left, top
    left, top, right, bottom = coords
    sx, sy = w/(right-left), h/(bottom-top)
    y, x = np.indices((h, w), dtype=np.float32)
    X, Y = (x[..., None]+.5)/sx+left, (y[..., None]+.5)/sy+top
    im = im.resize(size, Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(.52))
    rgb = np.asarray(im, dtype=np.float32)/255
    return (*np.split(rgb, 3, -1), rgb @ np.array([[.26], [.63], [.11]], dtype=np.float32))


def mask(*shapes):
    im = Image.new('L', (w*2, h*2))
    draw = ImageDraw.Draw(im)
    for shape in shapes:
        draw.polygon([((x-left)*sx*2, (y-top)*sy*2) for x, y in shape], 255)
    return np.asarray(im.resize(size, Image.Resampling.LANCZOS), dtype=np.float32)[..., None]/255


def below(*path):
    return mask([*path, (path[-1][0], 1000), (path[0][0], 1000)])


def save(name, rgb, alpha):
    im = Image.fromarray(np.uint8(255*clip(np.concatenate([rgb, alpha], -1))))
    f = args.out / (name+'.webp')
    im.save(f, quality=87, method=6, exact=False)
    print(f.name, f.stat().st_size)


def harbour(night):
    r,g,b,l = frame(source(86).crop((741,-24,1721,393)), (0,-24,980,393))
    ridge = below((0,192),(25,189),(49,177),(105,193),(166,192),(196,182),(227,164),
                  (270,154),(329,165),(352,161),(352,154),(383,163),(426,158),(475,170),
                  (511,172),(526,179),(551,164),(578,167),(616,157),(647,149),(680,140),
                  (708,150),(751,180),(771,197),(802,207),(835,205),(862,218),(880,216),
                  (911,226),(938,228),(978,241),(980,241))
    city = below((0,237),(10,237),(10,242),(55,242),(55,230),(86,230),(86,211),(100,211),
                 (100,208),(130,208),(130,235),(145,235),(145,218),(185,218),(185,203),
                 (240,203),(240,198),(268,198),(268,210),(292,210),(292,190),(312,190),
                 (312,215),(334,215),(334,201),(365,201),(365,171),(376,164),(386,174),
                 (386,203),(407,203),(407,175),(431,175),(431,197),(448,197),(448,216),
                 (480,216),(480,193),(497,193),(497,173),(516,173),(516,191),(539,191),
                 (539,218),(578,218),(578,207),(602,207),(602,213),(631,213),(631,134),
                 (634,105),(639,97),(648,95),(655,100),(659,120),(661,211),(674,211),
                 (674,201),(716,201),(716,220),(730,220),(730,180),(741,171),(753,180),
                 (753,205),(768,205),(768,232),(795,232),(795,206),(826,206),(826,216),
                 (850,216),(850,232),(878,232),(878,224),(904,224),(904,237),(980,248))
    alpha = np.maximum(ridge,city)
    water = below((0,305),(150,301),(380,301),(440,297),(560,294),(650,303),
                  (800,302),(900,297),(980,291))
    lights = clip((np.maximum(l,r*.85)-.44)*2)
    soft = blur(l,4)
    glow = blur(lights,7)
    if night:
        hills = mix('36548b','5072a0',(Y-130)/135)
        town = mix('071936','3673b1',.8*l+.7*soft)
        tint = mix('88eaff','ffb567',.37+(r-b)*1.5)
        town = mix(town,tint,lights*.95)+color('ffecca')*(glow*.40+lights**4*.20)
        sea = mix('071a3f','144778',(400-Y)/122)
        reflections = mix('58d4ff','ff9256',.45+(r-b)*2)
        sea += reflections*(.66*soft + .60*l+.34*r)
    else:
        hills = mix('89b9e3','d6edfa',(Y-133)/110)
        town = mix('0b4087','509be0',soft*1.28+.14+(222-Y)/225)
        town = mix(town,'ecfaff',.48*l+.22*lights)
        town += color('accffa')*(l-soft)*.29
        sea = mix('3b99dd','a2e8ff',(Y-292)/104)
        sea += color('ecffff')*(.26*soft+.32*l)
    sea = mix(sea,blur(soft,21)*color('ffffff')*.35+mix('0b254c','125588',(390-Y)/145) if night else
              mix('59b4e9','a7e7fc',(Y-296)/100), clip((Y-300)/20)*clip((X-774)/28))
    town = mix(hills+color('ffe7b9')*lights*(.7 if night else .25),town,city)
    save('hk-'+('night' if night else 'day'),mix(town,sea,water),alpha)


def river(night):
    r,g,b,l = frame(source(265).crop((0,-120,1580,551)), (0,-83.55,1100,383.6))
    ridge = below((0,99),(84,115),(110,120),(193,122),(231,127),(265,115),(310,115),
                  (354,108),(387,100),(449,85),(468,89),(481,81),(506,85),(535,74),
                  (554,83),(567,76),(632,90),(700,101),(773,119),(827,98),(879,94),
                  (931,97),(995,112),(1068,106),(1100,112))
    blocks = below((0,143),(94,141),(94,107),(111,107),(111,142),(118,142),(118,77),
                   (148,73),(148,153),(153,153),(153,118),(169,118),(169,149),(180,149),
                   (180,132),(198,132),(198,143),(232,143),(232,121),(249,121),(249,134),
                   (327,134),(327,148),(360,148),(360,87),(390,87),(390,148),(401,148),
                   (401,137),(421,137),(421,151),(430,151),(430,129),(444,129),(444,151),
                   (548,151),(548,141),(560,141),(560,154),(634,154),(634,145),(713,145),
                   (713,134),(730,130),(740,145),(740,125),(754,125),(754,151),(894,151),
                   (893,130),(934,127),(934,150),(981,150),(981,131),(1010,131),(1010,147),
                   (1032,147),(1032,130),(1071,128),(1071,117),(1100,117))
    tower = source(263).crop((705,0,965,1000))
    edge = [(22,475),(22,360),(26,301),(46,123),(51,88),(58,57),(64,54),(69,56),
            (74,80),(82,140),(95,300),(101,377),(101,475)]
    def pos(x,y):
        return (803+x*.43,-49+y*.43)
    shape = mask([pos(x,y) for x,y in edge])
    canvas = Image.new('RGB',size)
    canvas.paste(tower.resize((round(156*.43*sx),round(600*.43*sy)),Image.Resampling.LANCZOS),
                 (round(803*sx),round((-49-top)*sy)))
    glass = np.array(canvas.convert('L'),dtype=np.float32)[...,None]/255
    alpha = np.maximum(np.maximum(ridge,blocks),shape)
    lights = clip((np.maximum(r*.92,l)-.58)*2.6)
    warm = clip(.28+(r-b)*1.6)
    soft = blur(l,5)
    deck = 305-.061*X
    water = clip((Y-217)/10)*clip((X-(Y-232)*3.5-75)/32)*(1-clip((r-b)*1.5))
    if night:
        hills = mix('292962','636093',(Y-40)/140)
        spire = mix('221d56','e6c3f7',glass**2.3)
        town = mix('0b1036','4b61a4',.80*l+.22*soft)
        town = mix(town,mix('b6ddff','ffae62',warm),lights)+color('ffca92')*(.46*blur(lights,8)+.18*lights**4)
        sea = mix('171a4c','6165ad',l*1.5)+color('fca263')*clip((r-b)*2.4)*.88
    else:
        hills = mix('7d99ce','c9dcf6',(Y-40)/130)
        spire = mix('1b4a96','c5edff',glass**1.7)
        town = mix('20458b','92c8fd',.83*l+.25*soft+clip((195-Y)/85)*.21)
        town = mix(town,'fff2d1',lights*.61)
        sea = mix('3989cb','a4e2ff',l*.87+(Y-208)/275)
        sea += (l-soft)*color('dfeafa')*.5
        town = mix(town,'dd6553',clip((r-g)*2.5)*clip((28-abs(Y-deck))/8)*.86)
    hills = mix(hills,spire,shape)
    town = mix(town,sea,water)
    save('kr-'+('night' if night else 'day'),mix(hills,town,blocks),alpha)

def bridge(night):
    r,g,b,l = frame(source(198).crop((0,-48,1760,1044)), (0,-24,880,522))
    land = below((0,292),(90,299),(191,316),(300,329),(423,322),(445,313),
                 (480,310),(501,315),(530,326),(546,326),(569,337),(593,331),
                 (624,338),(656,332),(675,342),(693,341),(729,350),(773,350),
                 (797,350),(832,369),(857,372),(880,381))
    # Suppress the blue sky while preserving the fine vertical suspension cables.
    scarlet = clip((r-b+.08)*5)
    dark = clip((.47-l)*6)
    cables = clip((blur(l,2)-l-.022)*7)
    structure = np.maximum(scarlet,np.maximum(cables,dark))*clip((Y-28)/8)
    alpha = np.maximum(land,structure)
    deck = 297+.059*X+.000063*X*X
    fort = mask([(0,291),(139,308),(140,270),(160,264),(175,278),(176,495),
                 (353,497),(355,522),(0,522)])
    tower = mask([(461,473),(466,297),(530,300),(543,474)])
    pier = mask([(418,471),(582,471),(587,482),(418,483)])
    stanchions = np.maximum(np.maximum(tower,pier),fort)
    span = mask([(0,260),(140,291),(422,323),(619,342),(743,368),(772,380),
                 (772,391),(746,382),(642,364),(413,354),(0,344)])
    front = span + (1-land) + mask([(730,277),(751,277),(757,426),(731,426)])
    steel = np.maximum(clip(front),stanchions)
    steel = np.maximum(steel,clip((r-b+.04)*4)*clip((Y-369)/5)*clip((X-722)/6)*clip((760-X)/6))
    steel = steel*clip(scarlet+dark+front+fort+pier)
    shore = below((0,424),(321,424),(598,426),(785,425),(816,420),(880,417))
    if night:
        hills = mix('101c3e','4e5482',l)
        water = mix('081e43','4473a8',(l-.25)*1.32)
        metal = mix('351933','ff794a',l**1.35)
        metal += color('ff8b42')*clip(.65-abs(Y-deck)/9)*.96
        metal += color('ff7b32')*clip(1-abs(X-502)/65)*clip((460-Y)/235)*.39
    else:
        hills = mix('174979','a4cedf',l)
        water = mix('3188ba','abe1ef',(l-.2)*1.43)
        metal = mix('752741','ff7753',l*1.44)
        metal = mix(metal,'ffd6a2',clip((l-.64)*3))
    field = mix(hills, water, shore)
    save('us-'+('night' if night else 'day'),mix(field,metal,steel),alpha)


for night in [False,True]:
    harbour(night)
    river(night)
    bridge(night)
