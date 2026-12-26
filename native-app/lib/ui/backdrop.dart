/// The admin app's own atmospheric backdrop: a painted scene with optional
/// rain, bats and lightning.
///
/// This is the app's visual identity, not the website's seasonal theme: the
/// website theme never draws here. Everything is a CustomPainter, so it costs no
/// assets and scales to any window size.
library;

// ignore: deprecated_member_use
import 'dart:io';
import 'dart:math' as math;

// ignore: deprecated_member_use
import 'package:flutter/foundation.dart';
// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import 'brand.dart';

/// Everything the backdrop needs to draw one frame.
class BackdropSettings {
  const BackdropSettings({
    this.scene = 0,
    this.rain = true,
    this.bats = true,
    this.lightning = true,
    this.reducedMotion = false,
    this.performanceSaver = false,
    this.rainSpeed = 1,
    this.batSpeed = 1,
    this.customImagePath,
  });

  final int scene;
  final bool rain;
  final bool bats;
  final bool lightning;

  /// Keeps the scene and turns the motion off.
  final bool reducedMotion;

  /// Halves the particle count so a slow machine stays smooth.
  final bool performanceSaver;
  final double rainSpeed;
  final double batSpeed;

  /// A picture the admin picked to sit behind the scene, if any.
  final String? customImagePath;

  double get density => performanceSaver ? 0.5 : 1;

  BackdropSettings copyWith({
    int? scene,
    bool? rain,
    bool? bats,
    bool? lightning,
    bool? reducedMotion,
    bool? performanceSaver,
    double? rainSpeed,
    double? batSpeed,
    String? customImagePath,
    bool clearImage = false,
  }) => BackdropSettings(
    scene: scene ?? this.scene,
    rain: rain ?? this.rain,
    bats: bats ?? this.bats,
    lightning: lightning ?? this.lightning,
    reducedMotion: reducedMotion ?? this.reducedMotion,
    performanceSaver: performanceSaver ?? this.performanceSaver,
    rainSpeed: rainSpeed ?? this.rainSpeed,
    batSpeed: batSpeed ?? this.batSpeed,
    customImagePath: clearImage ? null : (customImagePath ?? this.customImagePath),
  );
}

/// Holds the current backdrop settings so a change in the appearance screen
/// repaints the shell immediately.
class BackdropController extends ChangeNotifier {
  BackdropController([this._settings = const BackdropSettings()]);

  BackdropSettings _settings;

  BackdropSettings get settings => _settings;

  void update(BackdropSettings value) {
    _settings = value;
    notifyListeners();
  }
}

/// Draws the scene, rain, bats and lightning behind the app.
class BackdropLayer extends StatefulWidget {
  const BackdropLayer({super.key, required this.settings});

  final BackdropSettings settings;

  @override
  State<BackdropLayer> createState() => _BackdropLayerState();
}

class _BackdropLayerState extends State<BackdropLayer> with TickerProviderStateMixin {
  late final AnimationController _scene;
  late final AnimationController _rain;
  late final AnimationController _bats;

  @override
  void initState() {
    super.initState();
    _scene = AnimationController(vsync: this, duration: const Duration(seconds: 12));
    _rain = AnimationController(vsync: this, duration: const Duration(milliseconds: 1600));
    _bats = AnimationController(vsync: this, duration: const Duration(seconds: 18));
    _sync();
  }

  @override
  void didUpdateWidget(covariant BackdropLayer oldWidget) {
    super.didUpdateWidget(oldWidget);
    _sync();
  }

  /// Reduced motion keeps one still frame; speeds scale the loops so a slower
  /// setting really is slower rather than just sparser.
  void _sync() {
    final settings = widget.settings;
    if (settings.reducedMotion) {
      _scene.stop();
      _rain.stop();
      _bats.stop();
      _scene.value = 0.12;
      _rain.value = 0;
      _bats.value = 0.3;
      return;
    }
    _scene.duration = const Duration(seconds: 12);
    _rain.duration = Duration(milliseconds: (1600 / settings.rainSpeed.clamp(.35, 2.5)).round());
    _bats.duration = Duration(milliseconds: (18000 / settings.batSpeed.clamp(.35, 2.5)).round());
    if (!_scene.isAnimating) _scene.repeat();
    if (!_rain.isAnimating) _rain.repeat();
    if (!_bats.isAnimating) _bats.repeat();
  }

  @override
  void dispose() {
    _scene.dispose();
    _rain.dispose();
    _bats.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final brand = Theme.of(context).extension<Brand>()!;
    final settings = widget.settings;
    return IgnorePointer(
      child: Stack(
        fit: StackFit.expand,
        children: [
          if (!kIsWeb && settings.customImagePath != null)
            Opacity(
              opacity: 0.35,
              child: Image.file(
                File(settings.customImagePath!),
                fit: BoxFit.cover,
                errorBuilder: (_, __, ___) => const SizedBox.shrink(),
              ),
            ),
          AnimatedBuilder(
            animation: Listenable.merge([_scene, _rain, _bats]),
            builder: (context, _) => CustomPaint(
              painter: BackdropPainter(
                _scene.value,
                _rain.value,
                _bats.value,
                brand.accent,
                brand.background,
                settings.scene,
                rainEnabled: settings.rain,
                batsEnabled: settings.bats,
                lightningEnabled: settings.lightning,
                density: settings.density,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class BackdropScenePainter extends CustomPainter {
  final double phase;
  final int scene;
  final Color accent;
  const BackdropScenePainter(this.phase,this.scene,this.accent);
  void _moon(Canvas canvas,Size size,double x,double y,double radius){
    final center=Offset(size.width*x,size.height*y);
    canvas.drawCircle(center,radius*1.55,Paint()..color=accent.withValues(alpha:.10));
    canvas.drawCircle(center,radius,Paint()..shader=RadialGradient(colors:[Colors.white.withValues(alpha:.94),accent.withValues(alpha:.72)]).createShader(Rect.fromCircle(center:center,radius:radius)));
  }
  void _stars(Canvas canvas,Size size){
    final random=math.Random(427+scene*31);
    for(var i=0;i<95;i++){
      final x=random.nextDouble()*size.width,y=random.nextDouble()*size.height*.72;
      final alpha=.18+.62*(.5+.5*math.sin(phase*math.pi*2+i*1.37));
      canvas.drawCircle(Offset(x,y),i%15==0?1.8:.75,Paint()..color=Colors.white.withValues(alpha:alpha));
    }
  }
  void _fog(Canvas canvas,Size size){
    for(var i=0;i<4;i++){
      final x=size.width*(.5+.22*math.sin(phase*math.pi*2+i*1.4));
      final rect=Rect.fromCenter(center:Offset(x,size.height*(.56+i*.085)),width:size.width*.58,height:size.height*.12);
      canvas.drawOval(rect,Paint()..shader=RadialGradient(colors:[accent.withValues(alpha:.10),accent.withValues(alpha:0)]).createShader(rect));
    }
  }
  void _city(Canvas canvas,Size size,{bool neon=false}){
    final random=math.Random(91+scene);
    var x=0.0;
    while(x<size.width){
      final w=size.width*(.045+random.nextDouble()*.065),h=size.height*(.18+random.nextDouble()*.32);
      final rect=Rect.fromLTWH(x,size.height-h,w,h);
      canvas.drawRect(rect,Paint()..color=const Color(0xFF080A12));
      for(var wx=x+5;wx<x+w-3;wx+=10){
        for(var wy=rect.top+9;wy<size.height-5;wy+=14){
          final lit=math.sin(wx*wy*.002+phase*7)>-.1;
          if(lit){canvas.drawRect(Rect.fromLTWH(wx,wy,2.6,4),Paint()..color=accent.withValues(alpha:.18+.38*(.5+.5*math.sin(phase*6+wx))));}
        }
      }
      if(neon){canvas.drawLine(Offset(x,rect.top),Offset(x+w,rect.top),Paint()..color=accent.withValues(alpha:.65)..strokeWidth=1.3);}
      x+=w+2;
    }
  }
  void _castle(Canvas canvas,Size size){
    final paint=Paint()..color=const Color(0xFF09080F);
    final ground=size.height*.82;
    canvas.drawRect(Rect.fromLTWH(size.width*.13,ground-size.height*.25,size.width*.74,size.height*.25),paint);
    for(final fraction in [.16,.30,.67,.80]){
      final h=size.height*((fraction==.30||fraction==.67)? .48 : .34);
      final rect=Rect.fromLTWH(size.width*fraction,ground-h,size.width*.12,h);
      canvas.drawRect(rect,paint);
      final roof=Path()..moveTo(rect.left-4,rect.top)..lineTo(rect.center.dx,rect.top-size.height*.10)..lineTo(rect.right+4,rect.top)..close();
      canvas.drawPath(roof,paint);
      canvas.drawRect(Rect.fromLTWH(rect.center.dx-2.5,rect.top+12,5,12),Paint()..color=accent.withValues(alpha:.72));
    }
    _moon(canvas,size,.77,.20,size.width*.06);
  }
  void _forest(Canvas canvas,Size size){
    final random=math.Random(22),dark=Paint()..color=const Color(0xFF030A08);
    for(var i=0;i<24;i++){
      final x=i*size.width/23+(random.nextDouble()-.5)*12,h=size.height*(.25+random.nextDouble()*.36),w=size.width*.022;
      final path=Path()..moveTo(x-w,size.height*.86)..lineTo(x-w*.4,size.height-h*.42)..lineTo(x-w*1.8,size.height-h*.42)..lineTo(x,size.height-h)..lineTo(x+w*1.8,size.height-h*.42)..lineTo(x+w*.4,size.height-h*.42)..lineTo(x+w,size.height*.86)..close();
      canvas.drawPath(path,dark);
    }
    _moon(canvas,size,.73,.19,size.width*.05);
  }
  void _mountains(Canvas canvas,Size size){
    for(var layer=0;layer<3;layer++){
      final path=Path()..moveTo(0,size.height*.78);
      for(var i=0;i<=10;i++){
        final x=size.width*i/10,y=size.height*(.44+layer*.12)+math.sin(i*2.1+layer)*size.height*.10;
        path.lineTo(x,y);
      }
      path.lineTo(size.width,size.height);path.lineTo(0,size.height);path.close();
      canvas.drawPath(path,Paint()..color=Color.lerp(const Color(0xFF0A101A),Colors.black,layer*.18)!);
    }
    for(var band=0;band<3;band++){
      final path=Path();
      for(var i=0;i<=55;i++){
        final x=size.width*i/55,y=size.height*(.22+band*.07)+math.sin(i*.15+phase*math.pi*2+band)*size.height*.025;
        if(i==0){path.moveTo(x,y);}else{path.lineTo(x,y);}
      }
      canvas.drawPath(path,Paint()..style=PaintingStyle.stroke..strokeWidth=5..strokeCap=StrokeCap.round..color=accent.withValues(alpha:.12));
    }
    _moon(canvas,size,.79,.18,size.width*.045);
  }
  void _waves(Canvas canvas,Size size){
    _moon(canvas,size,.5,.18,size.width*.055);
    for(var layer=0;layer<5;layer++){
      final path=Path()..moveTo(0,size.height*(.61+layer*.08));
      for(var i=0;i<=70;i++){
        final x=size.width*i/70,y=size.height*(.61+layer*.08)+math.sin(i*.19+phase*math.pi*2+layer)*size.height*.018;
        path.lineTo(x,y);
      }
      path.lineTo(size.width,size.height);path.lineTo(0,size.height);path.close();
      canvas.drawPath(path,Paint()..color=Color.lerp(const Color(0xFF061222),accent,.035+layer*.018)!);
      canvas.drawPath(path,Paint()..style=PaintingStyle.stroke..strokeWidth=1..color=accent.withValues(alpha:.16));
    }
  }
  void _dunes(Canvas canvas,Size size){
    _moon(canvas,size,.77,.19,size.width*.055);
    for(var layer=0;layer<4;layer++){
      final path=Path()..moveTo(0,size.height*(.69+layer*.08));
      for(var i=0;i<=60;i++){
        final x=size.width*i/60,y=size.height*(.69+layer*.08)+math.sin(i*.09+phase*math.pi*2+layer)*size.height*.035;
        path.lineTo(x,y);
      }
      path.lineTo(size.width,size.height);path.lineTo(0,size.height);path.close();
      canvas.drawPath(path,Paint()..color=Color.lerp(const Color(0xFF1B100C),accent,.04+layer*.025)!);
    }
  }
  void _embers(Canvas canvas,Size size){
    final random=math.Random(817+scene);
    for(var i=0;i<75;i++){
      final x=random.nextDouble()*size.width+math.sin(phase*math.pi*2+i)*7;
      final y=(1-((phase+i*.137)%1))*size.height;
      canvas.drawCircle(Offset(x,y),i%8==0?1.9:1.0,Paint()..color=accent.withValues(alpha:.20+.48*(1-y/size.height)));
    }
  }
  @override void paint(Canvas canvas,Size size){
    final rect=Offset.zero&size;
    final palette=switch(scene){
      1=><Color>[const Color(0xFF07060D),const Color(0xFF24152B),const Color(0xFF08070C)],
      2=><Color>[const Color(0xFF030A08),const Color(0xFF12271D),const Color(0xFF040807)],
      3=><Color>[const Color(0xFF050713),const Color(0xFF18203C),const Color(0xFF05070E)],
      4=><Color>[const Color(0xFF07101B),const Color(0xFF1B3443),const Color(0xFF050A13)],
      5=><Color>[const Color(0xFF040B17),const Color(0xFF0D263B),const Color(0xFF03070E)],
      6=><Color>[const Color(0xFF160D0A),const Color(0xFF3A2117),const Color(0xFF090706)],
      7=><Color>[const Color(0xFF070512),const Color(0xFF251443),const Color(0xFF05040C)],
      8=><Color>[const Color(0xFF090A12),const Color(0xFF1A1A28),const Color(0xFF06070B)],
      9=><Color>[const Color(0xFF10070A),const Color(0xFF36131A),const Color(0xFF070609)],
      10=><Color>[const Color(0xFF08080F),const Color(0xFF202033),const Color(0xFF05060A)],
      _=><Color>[const Color(0xFF08090F),const Color(0xFF141827),const Color(0xFF05060A)]
    };
    canvas.drawRect(rect,Paint()..shader=LinearGradient(begin:Alignment.topCenter,end:Alignment.bottomCenter,colors:palette).createShader(rect));
    _stars(canvas,size);
    switch(scene){
      case 1: _castle(canvas,size);_fog(canvas,size);break;
      case 2: _forest(canvas,size);_fog(canvas,size);break;
      case 3: _city(canvas,size,neon:true);break;
      case 4: _mountains(canvas,size);break;
      case 5: _waves(canvas,size);break;
      case 6: _dunes(canvas,size);break;
      case 7:
        for(var band=0;band<4;band++){
          final path=Path();
          for(var i=0;i<=75;i++){
            final t=i/75*math.pi*4+phase*math.pi*2+band,rad=size.width*(.05+i/75*.34);
            final point=Offset(size.width*.5+math.cos(t)*rad,size.height*.36+math.sin(t)*rad*.42);
            if(i==0){path.moveTo(point.dx,point.dy);}else{path.lineTo(point.dx,point.dy);}
          }
          canvas.drawPath(path,Paint()..style=PaintingStyle.stroke..strokeWidth=1.4..color=accent.withValues(alpha:.18));
        }
        break;
      case 8: _city(canvas,size);_fog(canvas,size);break;
      case 9: _castle(canvas,size);_embers(canvas,size);break;
      case 10: _moon(canvas,size,.5,.18,size.width*.05);_city(canvas,size);_fog(canvas,size);_embers(canvas,size);break;
    }
    if(scene!=3&&scene!=7){_embers(canvas,size);}
    canvas.drawRect(rect,Paint()..shader=RadialGradient(center:Alignment.center,radius:1.15,colors:[Colors.transparent,Colors.black.withValues(alpha:.38)]).createShader(rect));
  }
  @override bool shouldRepaint(covariant BackdropScenePainter oldDelegate)=>oldDelegate.phase!=phase||oldDelegate.scene!=scene||oldDelegate.accent!=accent;
}

class BackdropRainDrop {
  final double x, y, length, opacity;
  final int speed;
  const BackdropRainDrop(this.x,this.y,this.length,this.opacity,this.speed);
}

class BackdropPainter extends CustomPainter {
  final double phase,rainPhase,batPhase; final Color accent,background; final int seed;
  final bool rainEnabled,batsEnabled,lightningEnabled; final double density;
  BackdropPainter(this.phase,this.rainPhase,this.batPhase,this.accent,this.background,this.seed,{this.rainEnabled=true,this.batsEnabled=true,this.lightningEnabled=true,this.density=1});
  static final List<BackdropRainDrop> _rainDrops=List<BackdropRainDrop>.generate(240,(i){
    final random=math.Random(0x4B484F46+i*7919);
    return BackdropRainDrop(random.nextDouble(),random.nextDouble(),10+random.nextDouble()*15,.20+random.nextDouble()*.16,1+(i%3));
  },growable:false);
  double _pulse(double center,double width)=>(1-(phase-center).abs()/width).clamp(0.0,1.0).toDouble();
  Path _randomBolt(math.Random r,Size size){
    // Realistic cloud-to-ground bolt: always starts above the skyline and
    // travels down through the scene, with a short branching leader.
    var point=Offset(size.width*(.12+r.nextDouble()*.76),-8);
    final path=Path()..moveTo(point.dx,point.dy);
    final step=size.height*(.075+r.nextDouble()*.025);
    for(var i=0;i<11;i++){
      final jitter=(r.nextDouble()-.5)*step*1.45;
      point=Offset((point.dx+jitter).clamp(0,size.width).toDouble(),point.dy+step);
      path.lineTo(point.dx,point.dy);
    }
    var branchPoint=Offset((point.dx+(r.nextDouble()-.5)*size.width*.18).clamp(0,size.width).toDouble(),(point.dy-size.height*.22).clamp(0,size.height).toDouble());
    final branch=Path()..moveTo(branchPoint.dx,branchPoint.dy);
    for(var i=0;i<4;i++){
      branchPoint=Offset((branchPoint.dx+(r.nextDouble()-.5)*size.width*.10).clamp(0,size.width).toDouble(),(branchPoint.dy+size.height*.055).clamp(0,size.height).toDouble());
      branch.lineTo(branchPoint.dx,branchPoint.dy);
    }
    path.addPath(branch,Offset.zero);
    return path;
  }
  @override void paint(Canvas canvas,Size size){
    final rect=Offset.zero&size;final primary=lightningEnabled?_pulse(.19,.035):0.0,after=lightningEnabled?_pulse(.235,.018)*.72:0.0,far=lightningEnabled?_pulse(.69,.028)*.42:0.0;
    final flash=(primary+after+far).clamp(0.0,1.0).toDouble();final tint=Color.lerp(accent,Colors.white,.18)!;
    canvas.drawRect(rect,Paint()..color=Colors.black.withValues(alpha:.018));
    canvas.drawRect(rect,Paint()..shader=RadialGradient(center:Alignment(-.55,-.75),radius:1.25,colors:[accent.withValues(alpha:.032),background.withValues(alpha:0)]).createShader(rect));
    canvas.drawRect(rect,Paint()..shader=RadialGradient(center:Alignment(-.9+(seed%17)/17*1.8,-.95+(seed%11)/11*.45),radius:1,colors:[accent.withValues(alpha:.012+.085*flash),background.withValues(alpha:0)]).createShader(rect));
    // Keep the city image crisp; atmospheric movement comes from rain and lightning, not a blur layer.
    // Brief theme-colored skyline edge reflections during lightning flashes.
    if(flash>.015){
      final reflection=Paint()..color=Color.lerp(accent,Colors.white,.25)!.withValues(alpha:(flash*.42).clamp(0,.42))..style=PaintingStyle.stroke..strokeWidth=1.15..strokeCap=StrokeCap.round..maskFilter=const MaskFilter.blur(BlurStyle.normal,2.2);
      final edge=Path();
      final points=<Offset>[
        Offset(size.width*.025,size.height*.78),Offset(size.width*.025,size.height*.69),Offset(size.width*.055,size.height*.69),
        Offset(size.width*.055,size.height*.62),Offset(size.width*.09,size.height*.62),Offset(size.width*.09,size.height*.73),
        Offset(size.width*.145,size.height*.73),Offset(size.width*.145,size.height*.57),Offset(size.width*.17,size.height*.54),
        Offset(size.width*.17,size.height*.76),Offset(size.width*.23,size.height*.76),Offset(size.width*.23,size.height*.60),
        Offset(size.width*.27,size.height*.60),Offset(size.width*.27,size.height*.74),Offset(size.width*.32,size.height*.74),
        Offset(size.width*.32,size.height*.53),Offset(size.width*.35,size.height*.49),Offset(size.width*.35,size.height*.75),
        Offset(size.width*.41,size.height*.75),Offset(size.width*.41,size.height*.63),Offset(size.width*.46,size.height*.63),
        Offset(size.width*.46,size.height*.77),Offset(size.width*.52,size.height*.77),Offset(size.width*.52,size.height*.56),
        Offset(size.width*.56,size.height*.56),Offset(size.width*.56,size.height*.73),Offset(size.width*.62,size.height*.73),
        Offset(size.width*.62,size.height*.48),Offset(size.width*.65,size.height*.45),Offset(size.width*.65,size.height*.76),
        Offset(size.width*.71,size.height*.76),Offset(size.width*.71,size.height*.64),Offset(size.width*.76,size.height*.64),
        Offset(size.width*.76,size.height*.77),Offset(size.width*.82,size.height*.77),Offset(size.width*.82,size.height*.58),
        Offset(size.width*.86,size.height*.58),Offset(size.width*.86,size.height*.75),Offset(size.width*.92,size.height*.75),
        Offset(size.width*.92,size.height*.66),Offset(size.width*.96,size.height*.66),Offset(size.width*.96,size.height*.79)
      ];
      edge.moveTo(points.first.dx,points.first.dy);
      for(final p in points.skip(1)){edge.lineTo(p.dx,p.dy);}
      canvas.drawPath(edge,reflection);
    }
    // Fine, continuous rain: warm translucent streaks with a subtle lightning response.
    final rainTint=Color.lerp(const Color(0xFFB8C9DA),Colors.white,.20)!;
    final rainPaint=Paint()
      ..color=rainTint
      ..style=PaintingStyle.stroke
      ..strokeCap=StrokeCap.round
      ..strokeWidth=1.05;
    if(rainEnabled){
      for(final drop in _rainDrops.take((_rainDrops.length*density).round())){
      final length=drop.length;
      // Each drop completes an integer number of full loops, so the rain never
      // pauses or jumps when the lightning animation returns to phase zero.
      final travel=rainPhase*(size.height+length)*drop.speed;
      final y=(drop.y*size.height+travel)%(size.height+length)-length;
      final x=drop.x*size.width;
      rainPaint.color=rainTint.withValues(alpha:(drop.opacity*1.25*(1+1.15*flash)).clamp(0.0,.42).toDouble());
      canvas.drawLine(Offset(x,y),Offset(x+2.5,y+length),rainPaint);
      }
    }
    if(lightningEnabled&&flash>.025){
      final random=math.Random(seed),bolt=_randomBolt(random,size),secondary=_randomBolt(random,size);
      final glow=Paint()..color=accent.withValues(alpha:.52*flash)..style=PaintingStyle.stroke..strokeCap=StrokeCap.round..strokeJoin=StrokeJoin.round..strokeWidth=(density<1?7:10)..maskFilter=MaskFilter.blur(BlurStyle.normal,density<1?11:18);
      final middle=Paint()..color=tint.withValues(alpha:.72*flash)..style=PaintingStyle.stroke..strokeCap=StrokeCap.round..strokeJoin=StrokeJoin.round..strokeWidth=(density<1?2.5:3.2)..maskFilter=MaskFilter.blur(BlurStyle.normal,density<1?2:3.5);
      final core=Paint()..color=Colors.white.withValues(alpha:.94*flash)..style=PaintingStyle.stroke..strokeCap=StrokeCap.round..strokeJoin=StrokeJoin.round..strokeWidth=1.15;
      canvas.drawPath(bolt,glow);canvas.drawPath(bolt,middle);canvas.drawPath(bolt,core);
      final farGlow=Paint()..color=accent.withValues(alpha:.24*far)..style=PaintingStyle.stroke..strokeWidth=(density<1?3.5:5)..maskFilter=MaskFilter.blur(BlurStyle.normal,density<1?7:12);
      final farCore=Paint()..color=tint.withValues(alpha:.38*far)..style=PaintingStyle.stroke..strokeWidth=1;
      canvas.drawPath(secondary,farGlow);canvas.drawPath(secondary,farCore);
    }
    if(batsEnabled){
      final batPaint=Paint()..color=const Color(0xFF111B2A).withValues(alpha:.92*(density < 1 ? .88 : 1));
      final batEdge=Paint()..color=Color.lerp(accent,const Color(0xFFE2EAF4),.28)!.withValues(alpha:.58)..style=PaintingStyle.stroke..strokeWidth=1.05;
      const flightRates=<double>[1,1,2,1,2,1,1];
      for(var i=0;i<(7*density).ceil();i++){
        // Bats follow smooth looping flight paths with individual offsets,
        // gentle banking and natural changes in altitude.
        final rate=flightRates[i%flightRates.length];
        // Each bat crosses the scene in one direction; the wrap happens well
        // outside the visible frame, avoiding the abrupt mid-screen turn/flip.
        final travel=(batPhase*rate+i*.173)%1.0;
        final x=size.width*(travel*1.24-.12);
        final lane=i%4;
        final flightPhase=batPhase*rate*math.pi*2+i*.71;
        final y=size.height*(.13+lane*.095)
          +math.sin(flightPhase)*size.height*.03
          +math.sin(flightPhase*.53+i*1.9)*size.height*.018;
        final scale=(.76+(i%3)*.12)*(1+.04*math.sin(flightPhase));
        // Uneven power strokes alternate with short, smooth glides.
        final wingCycle=batPhase*rate*5.0+i*.237;
        final wingWave=(math.sin(wingCycle*math.pi*2)+.24*math.sin(wingCycle*math.pi*4+1.1)).clamp(-1.0,1.0);
        final bank=math.sin(flightPhase)*.11;
        canvas.save();canvas.translate(x,y);canvas.rotate(bank);canvas.scale(scale,scale);
        final flap=wingWave;
        final wingTip=-17-flap*9;
        // Distinct bat anatomy: upright ears, long pointed wing fingers and deep membrane scallops.
        final bat=Path()
          // Ears and compact head.
          ..moveTo(-3,-3)
          ..lineTo(-6,-17)..lineTo(-1,-11)..lineTo(0,-7)
          ..lineTo(1,-11)..lineTo(6,-17)..lineTo(3,-3)
          // Right wing: long pointed outer tip, finger-like joints and scalloped membrane.
          ..cubicTo(9,-7,19,-15,31,wingTip)
          ..lineTo(25,-3)
          ..lineTo(18,-10)..lineTo(20,1)
          ..lineTo(10,-6)..lineTo(11,6)
          ..lineTo(1,2)
          // Left wing mirrors the anatomy without becoming a rounded butterfly shape.
          ..lineTo(-1,2)
          ..lineTo(-11,6)..lineTo(-10,-6)
          ..lineTo(-20,1)..lineTo(-18,-10)
          ..lineTo(-25,-3)
          ..lineTo(-31,wingTip)
          ..cubicTo(-19,-15,-9,-7,-3,-3)
          ..close();
        canvas.drawPath(bat,batPaint);
        canvas.drawPath(bat,batEdge);
        final body=Paint()..color=batPaint.color.withValues(alpha:.98);
        canvas.drawOval(Rect.fromCenter(center:const Offset(0,1),width:4.8,height:13),body);
        // Small tail notch reinforces the recognizable bat silhouette.
        final tail=Path()..moveTo(-2,6)..lineTo(0,10)..lineTo(2,6);
        final tailPaint = Paint()
          ..color = batPaint.color
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.4
          ..strokeCap = StrokeCap.round;
        canvas.drawPath(tail, tailPaint);
        canvas.restore();
      }
    }
  }
  @override bool shouldRepaint(covariant BackdropPainter old)=>old.phase!=phase||old.rainPhase!=rainPhase||old.batPhase!=batPhase||old.accent!=accent||old.background!=background||old.seed!=seed||old.rainEnabled!=rainEnabled||old.batsEnabled!=batsEnabled||old.lightningEnabled!=lightningEnabled||old.density!=density;
}